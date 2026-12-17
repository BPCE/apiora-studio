import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import type { readFile as NodeReadFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, posix, relative, resolve } from 'node:path';
import { bundleAndLoadRuleset } from '@stoplight/spectral-ruleset-bundler/with-loader';
import { virtualFs } from '@stoplight/spectral-ruleset-bundler/plugins/virtualFs';
import type { IO } from '@stoplight/spectral-ruleset-bundler';
import { parse } from 'yaml';

const sha256 = (bytes: Uint8Array | string) =>
  createHash('sha256').update(bytes).digest('hex');
const virtualRoot = '/apiora-ruleset';
const runtimeRequire = createRequire(
  createRequire(
    typeof __filename === 'string' ? __filename : import.meta.url,
  ).resolve('@stoplight/spectral-ruleset-bundler'),
);
const builtinNames = [
  '@stoplight/spectral-core',
  '@stoplight/spectral-formats',
  '@stoplight/spectral-functions',
  '@stoplight/spectral-parsers',
  '@stoplight/spectral-ref-resolver',
  '@stoplight/spectral-rulesets',
  '@stoplight/spectral-runtime',
  '@stoplight/spectral-ruleset-bundler',
].sort();
const runtime = () =>
  Object.fromEntries(
    builtinNames.map((name) => {
      let directory = dirname(runtimeRequire.resolve(name));

      while (true) {
        try {
          const metadata = JSON.parse(
            readFileSync(resolve(directory, 'package.json'), 'utf8'),
          ) as { name: string; version: string };

          if (metadata.name === name) return [name, metadata.version];
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }

        const parent = dirname(directory);

        if (parent === directory)
          throw new Error(`Cannot identify engine dependency: ${name}`);

        directory = parent;
      }
    }),
  );

export interface RulesetBundleManifest {
  format: 1;
  entry: string;
  runtime: Record<string, string>;
  files: { path: string; size: number; sha256: string }[];
}

interface Bundle {
  manifest: RulesetBundleManifest;
  files: Record<string, string>;
}

const checkPath = (path: string) => {
  if (
    typeof path !== 'string' ||
    !path ||
    path.includes(':') ||
    path.includes('\\') ||
    path.includes('\0') ||
    isAbsolute(path) ||
    posix.normalize(path) !== path ||
    path === '..' ||
    path.startsWith('../')
  ) {
    throw new Error(`Invalid bundle path: ${path}`);
  }

  return path;
};
const noNetwork: IO['fetch'] = async () => {
  throw new Error('Remote ruleset dependencies are forbidden');
};

// The existing Spectral migrator handles YAML/extends/functions; Rollup handles JS imports.
// All reads go through this IO, including JavaScript, with no host-filesystem fallback.
async function compile(entry: string, read: (path: string) => Promise<Buffer>) {
  const io: IO = {
    fetch: noNetwork,
    fs: {
      promises: {
        readFile: (async (file: unknown, encoding: unknown) => {
          if (typeof file !== 'string' || !file.startsWith(`${virtualRoot}/`)) {
            throw new Error(
              `Ruleset dependency outside bundle: ${String(file)}`,
            );
          }

          const path = checkPath(file.slice(virtualRoot.length + 1));
          const bytes = await read(path);

          if (/\.(json|ya?ml)$/.test(path)) {
            const yaml = parse(bytes.toString('utf8'));
            // Spectral's YAML migrator has its own fetch default: reject remote extends before it runs.
            const checkImports = (value: unknown): void => {
              if (!value || typeof value !== 'object') return;

              const record = value as Record<string, unknown>;

              if ('extends' in record) {
                const entries = Array.isArray(record.extends)
                  ? record.extends
                  : [record.extends];

                for (const entry of entries) {
                  const dependency = Array.isArray(entry) ? entry[0] : entry;

                  if (
                    typeof dependency === 'string' &&
                    ![
                      'spectral:oas',
                      'spectral:asyncapi',
                      'spectral:arazzo',
                    ].includes(dependency) &&
                    !dependency.startsWith('./') &&
                    !dependency.startsWith('../')
                  ) {
                    throw new Error(
                      `Remote/non-local ruleset dependency in ${path}: ${dependency}`,
                    );
                  }
                }
              }

              if (
                typeof record.functionsDir === 'string' &&
                /[:\\]/.test(record.functionsDir)
              ) {
                throw new Error(
                  `Remote/non-local functions directory in ${path}`,
                );
              }

              Object.values(record).forEach(checkImports);
            };
            checkImports(yaml);
          }

          return encoding ? bytes.toString('utf8') : bytes;
        }) as typeof NodeReadFile,
      },
    },
  };
  return bundleAndLoadRuleset(`${virtualRoot}/${entry}`, io, [
    {
      name: 'apiora-local-only',
      options(options) {
        return {
          ...options,
          external(id) {
            if (
              builtinNames.includes(id) &&
              id !== '@stoplight/spectral-ruleset-bundler'
            )
              return true;

            if (!id.startsWith('.') && !id.startsWith('/')) {
              throw new Error(`Non-local ruleset import forbidden: ${id}`);
            }

            return false;
          },
        };
      },
      transform(code, id) {
        // Reject unbounded module loading rather than silently leaving a runtime import.
        const visit = (node: unknown): void => {
          if (!node || typeof node !== 'object') return;

          const item = node as Record<string, unknown>;

          if (
            item.type === 'ImportExpression' ||
            (item.type === 'CallExpression' &&
              (item.callee as { name?: string })?.name === 'require')
          ) {
            throw new Error(
              `Dynamic imports/require are unsupported in bundle: ${id}`,
            );
          }

          for (const value of Object.values(item)) {
            if (Array.isArray(value)) value.forEach(visit);
            else if (value && typeof value === 'object') visit(value);
          }
        };
        visit(this.parse(code));
        return null;
      },
    },
    virtualFs(io),
  ]);
}

/** Portable JSON object for immutable S3 storage; hash identifies the canonical manifest.
 * root bounds allowed files; resources lists auxiliary local files not imported by Spectral.
 * Spectral builtins belong to the pinned engine, not to arbitrary node_modules in this bundle.
 */
export async function prepareRulesetBundle(
  root: string,
  entry: string,
  resources: string[] = [],
) {
  checkPath(entry);
  const sourceRoot = await realpath(root);
  const files = new Map<string, Buffer>();
  const collect = async (path: string) => {
    checkPath(path);
    const absolute = resolve(sourceRoot, path);

    // Reject symlinks, including parent-directory links, instead of following external trees.
    if (
      (await realpath(absolute)) !== absolute ||
      relative(sourceRoot, absolute).startsWith('..')
    ) {
      throw new Error(`Symlink or escaping ruleset dependency: ${path}`);
    }

    const bytes = await readFile(absolute);

    if (files.has(path) && !files.get(path)!.equals(bytes)) {
      throw new Error(`Ruleset changed during preparation: ${path}`);
    }

    files.set(path, bytes);
    return bytes;
  };
  await compile(entry, collect);

  for (const resource of resources) await collect(resource);

  const paths = [...files.keys()].sort();
  const manifest: RulesetBundleManifest = {
    format: 1,
    entry,
    runtime: runtime(),
    files: paths.map((path) => ({
      path,
      size: files.get(path)!.length,
      sha256: sha256(files.get(path)!),
    })),
  };
  const bundle: Bundle = {
    manifest,
    files: Object.fromEntries(
      paths.map((path) => [path, files.get(path)!.toString('base64')]),
    ),
  };
  return {
    hash: sha256(JSON.stringify(manifest)),
    bytes: Buffer.from(JSON.stringify(bundle)),
    manifest,
  };
}

/** Verify every delivered file before executing any ruleset code. No extraction required. */
export async function loadRulesetBundle(
  bytes: Uint8Array,
  expectedHash: string,
) {
  const bundle = JSON.parse(Buffer.from(bytes).toString('utf8')) as Bundle;
  const { manifest, files } = bundle;

  if (
    manifest.format !== 1 ||
    sha256(JSON.stringify(manifest)) !== expectedHash
  ) {
    throw new Error('Ruleset bundle manifest/hash mismatch');
  }

  // Format 1 stores sources, not compiled code. The producer versions are hashed
  // provenance. Recompile with the worker's fingerprinted builtins after verification.
  const producer = manifest.runtime;
  if (
    !producer ||
    Object.keys(producer).length !== builtinNames.length ||
    builtinNames.some(
      (name) => typeof producer[name] !== 'string' || !producer[name]?.trim(),
    )
  ) {
    throw new Error('Invalid Spectral runtime manifest');
  }

  checkPath(manifest.entry);
  const verified = new Map<string, Buffer>();

  for (const file of manifest.files) {
    checkPath(file.path);

    if (verified.has(file.path) || !Object.hasOwn(files, file.path)) {
      throw new Error(`Incomplete/duplicate bundle file: ${file.path}`);
    }

    const content = Buffer.from(files[file.path]!, 'base64');

    if (content.length !== file.size || sha256(content) !== file.sha256) {
      throw new Error(`Corrupt bundle file: ${file.path}`);
    }

    verified.set(file.path, content);
  }

  if (Object.keys(files).length !== verified.size)
    throw new Error('Unmanifested bundle files');

  return compile(manifest.entry, async (path) => {
    const content = verified.get(path);

    if (!content) throw new Error(`Incomplete bundle dependency: ${path}`);

    return content;
  });
}

export { runtime as getSpectralRuntimeVersions };
