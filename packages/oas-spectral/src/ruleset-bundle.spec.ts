import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  mkdtemp,
  mkdir,
  cp,
  writeFile,
  readFile,
  rm,
  utimes,
  symlink,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Socket } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareRulesetBundle, loadRulesetBundle } from './ruleset-bundle';
import { lintOpenApiContent } from './lint-openapi';
import * as spectralCore from '@stoplight/spectral-core';

const { Spectral } =
  (spectralCore as typeof spectralCore & { default?: typeof spectralCore })
    .default ?? spectralCore;

const roots: string[] = [];

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'apiora-bundle-'));
  roots.push(root);
  await mkdir(join(root, 'functions'));
  await writeFile(
    join(root, 'ruleset.yaml'),
    'extends: ./needs.yaml\nrules: {}\n',
  );
  await writeFile(
    join(root, 'needs.yaml'),
    'extends: ./custom.mjs\nrules: {}\n',
  );
  await writeFile(
    join(root, 'custom.mjs'),
    "import check from './functions/check.mjs'; export default {rules:{test:{given:'$',then:{function:check}}}};",
  );
  await writeFile(
    join(root, 'functions/check.mjs'),
    'export default function check() {return [];}',
  );
  return root;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

describe('immutable ruleset bundles', () => {
  it('is portable across roots and timestamps; includes transitive JS and auxiliary resources', async () => {
    const root = await fixture();
    await writeFile(join(root, 'resource.txt'), 'local resource');
    const first = await prepareRulesetBundle(root, 'ruleset.yaml', [
      'resource.txt',
    ]);
    const other = await fixture();
    await cp(root, other, { recursive: true });
    await utimes(join(other, 'ruleset.yaml'), 1, 1);
    const second = await prepareRulesetBundle(other, 'ruleset.yaml', [
      'resource.txt',
    ]);
    expect(second.hash).toBe(first.hash);
    expect(second.bytes).toEqual(first.bytes);
    expect(first.manifest.files.map((file) => file.path)).toEqual([
      'custom.mjs',
      'functions/check.mjs',
      'needs.yaml',
      'resource.txt',
      'ruleset.yaml',
    ]);
    await writeFile(
      join(other, 'functions/check.mjs'),
      'export default function check() {return undefined;}',
    );
    expect(
      (await prepareRulesetBundle(other, 'ruleset.yaml', ['resource.txt']))
        .hash,
    ).not.toBe(first.hash);
    await cp(root, other, { recursive: true });
    await writeFile(
      join(other, 'needs.yaml'),
      `${await readFile(join(other, 'needs.yaml'), 'utf8')}# changed Needs\n`,
    );
    expect(
      (await prepareRulesetBundle(other, 'ruleset.yaml', ['resource.txt']))
        .hash,
    ).not.toBe(first.hash);
  });

  it('recompiles verified sources across runtime upgrades without changing the stored bundle', async () => {
    const root = await fixture();
    const prepared = await prepareRulesetBundle(root, 'ruleset.yaml');
    const bundle = JSON.parse(prepared.bytes.toString());
    bundle.manifest.runtime['@stoplight/spectral-runtime'] = '1.1.5';
    const bytes = Buffer.from(JSON.stringify(bundle));
    const hash = createHash('sha256')
      .update(JSON.stringify(bundle.manifest))
      .digest('hex');
    await rm(root, { recursive: true });
    const spectral = new Spectral();
    spectral.setRuleset(await loadRulesetBundle(bytes, hash));
    expect(await spectral.run({ paths: {} })).toEqual([]);
    expect(bytes.toString()).toBe(JSON.stringify(bundle));
    await expect(loadRulesetBundle(bytes, prepared.hash)).rejects.toThrow(
      'hash mismatch',
    );
    bundle.files['functions/check.mjs'] =
      Buffer.from('changed').toString('base64');
    await expect(
      loadRulesetBundle(Buffer.from(JSON.stringify(bundle)), hash),
    ).rejects.toThrow('Corrupt');
  });

  it('rejects missing builtin provenance even for a matching manifest hash', async () => {
    const prepared = await prepareRulesetBundle(
      await fixture(),
      'ruleset.yaml',
    );
    const bundle = JSON.parse(prepared.bytes.toString());
    delete bundle.manifest.runtime['@stoplight/spectral-core'];
    const hash = createHash('sha256')
      .update(JSON.stringify(bundle.manifest))
      .digest('hex');
    await expect(
      loadRulesetBundle(Buffer.from(JSON.stringify(bundle)), hash),
    ).rejects.toThrow('Invalid Spectral runtime manifest');
  });

  it('fails explicitly on missing/corrupt files before evaluation', async () => {
    const root = await fixture();
    const prepared = await prepareRulesetBundle(root, 'ruleset.yaml');
    const missing = JSON.parse(prepared.bytes.toString());
    delete missing.files['functions/check.mjs'];
    await expect(
      loadRulesetBundle(Buffer.from(JSON.stringify(missing)), prepared.hash),
    ).rejects.toThrow('Incomplete');
    const corrupt = JSON.parse(prepared.bytes.toString());
    corrupt.files['functions/check.mjs'] =
      Buffer.from('changed').toString('base64');
    await expect(
      loadRulesetBundle(Buffer.from(JSON.stringify(corrupt)), prepared.hash),
    ).rejects.toThrow('Corrupt');
    await expect(loadRulesetBundle(prepared.bytes, 'wrong')).rejects.toThrow(
      'hash mismatch',
    );
    await rm(join(root, 'functions/check.mjs'));
    await expect(prepareRulesetBundle(root, 'ruleset.yaml')).rejects.toThrow();
  });

  it('loads after deleting the source tree without any network', async () => {
    const network = vi
      .spyOn(Socket.prototype, 'connect')
      .mockImplementation(() => {
        throw new Error('Network forbidden');
      });
    const root = await fixture();
    const prepared = await prepareRulesetBundle(root, 'ruleset.yaml');
    await rm(root, { recursive: true });
    expect(
      await loadRulesetBundle(prepared.bytes, prepared.hash),
    ).toBeDefined();
    expect(network).not.toHaveBeenCalled();
  });

  it.each([
    "import 'https://cdn.example.test/rules.mjs'; export default {};",
    "import 'missing-package'; export default {};",
    "import fs from 'node:fs'; export default {};",
    "export default {rules:{}}; import('./functions/check.mjs');",
  ])('rejects non-local or unbounded module resolution: %s', async (code) => {
    const root = await fixture();
    await writeFile(join(root, 'custom.mjs'), code);
    await expect(prepareRulesetBundle(root, 'ruleset.yaml')).rejects.toThrow(
      /forbidden|unsupported/,
    );
  });

  it('collects implicit functions/*.js and their transitive imports', async () => {
    const root = await fixture();
    await writeFile(
      join(root, 'ruleset.yaml'),
      'functions: [custom]\nrules:\n  local:\n    given: $\n    then:\n      function: custom\n',
    );
    await writeFile(
      join(root, 'functions/custom.js'),
      "export { default } from './check.mjs';",
    );
    const bundle = await prepareRulesetBundle(root, 'ruleset.yaml');
    expect(bundle.manifest.files.map((file) => file.path)).toEqual([
      'functions/check.mjs',
      'functions/custom.js',
      'ruleset.yaml',
    ]);
    expect(await loadRulesetBundle(bundle.bytes, bundle.hash)).toBeDefined();
  });

  it('isolates A → B → A for fresh compilations and the warm Spectral cache without resets', async () => {
    const root = await fixture();
    const bundles = [];
    for (const version of ['A', 'B']) {
      // Same transitive module path, different bytes; only this function changes.
      await writeFile(
        join(root, 'functions/check.mjs'),
        `export default function check() { return [{ message: 'bundle ${version}' }]; }`,
      );
      const bundle = await prepareRulesetBundle(root, 'ruleset.yaml');
      const path = join(root, `${bundle.hash}.json`);
      await writeFile(path, bundle.bytes, { flag: 'wx' });
      bundles.push({ ...bundle, path });
    }
    const [a, b] = bundles;
    expect(a!.hash).not.toBe(b!.hash);
    const yaml = 'value: true';
    for (const [bundle, message] of [
      [a!, 'bundle A'],
      [b!, 'bundle B'],
      [a!, 'bundle A'],
    ] as const) {
      // Force compilation again to exercise transitive module isolation independently of the cache.
      const spectral = new Spectral();
      spectral.setRuleset(await loadRulesetBundle(bundle.bytes, bundle.hash));
      expect(
        (await spectral.run(yaml)).map(({ code, message }) => ({
          code,
          message,
        })),
      ).toEqual([{ code: 'test', message }]);
      // The last A uses the existing runner cache: no global reset between analyses.
      const diagnostics = await lintOpenApiContent(yaml, {
        attachPositions: false,
        rulesetRef: { kind: 'bundle', path: bundle.path, hash: bundle.hash },
      });
      expect(
        diagnostics.map(({ code, message }) => ({ code, message })),
      ).toEqual([{ code: 'test', message }]);
    }
  });

  it('supports the built ESM and CommonJS public exports', async () => {
    const root = await fixture();
    const dist = fileURLToPath(new URL('../dist/', import.meta.url));
    const hashes = [
      {
        entry: 'index.js',
        mode: 'module',
        load: 'await import(process.argv[1])',
      },
      {
        entry: 'index.cjs',
        mode: 'commonjs',
        load: 'require(process.argv[1])',
      },
    ].map(({ entry, mode, load }) =>
      execFileSync(
        process.execPath,
        [
          `--input-type=${mode}`,
          '-e',
          `
        const api = ${load};
        (async () => {
          const bundle = await api.prepareRulesetBundle(process.argv[2], 'ruleset.yaml');
          await api.loadRulesetBundle(bundle.bytes, bundle.hash);
          console.log(bundle.hash);
        })().catch(error => { console.error(error); process.exitCode = 1; });
      `,
          join(dist, entry),
          root,
        ],
        { encoding: 'utf8' },
      ).trim(),
    );
    expect(hashes[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(hashes[1]).toBe(hashes[0]);
  });

  it('rejects escaping paths and symlink dependencies', async () => {
    const root = await fixture();
    await expect(prepareRulesetBundle(root, '../ruleset.yaml')).rejects.toThrow(
      'Invalid bundle path',
    );
    await rm(join(root, 'functions/check.mjs'));
    await symlink(join(root, 'custom.mjs'), join(root, 'functions/check.mjs'));
    await expect(prepareRulesetBundle(root, 'ruleset.yaml')).rejects.toThrow(
      'Symlink',
    );
  });

  it.each([
    'extends: https://example.test/rules.yaml\n',
    'extends: missing-package\n',
    'overrides:\n  - files: ["*.yaml"]\n    extends: https://example.test/rules\n',
  ])(
    'rejects non-local YAML extends before the migrator can fetch them: %s',
    async (yaml) => {
      const network = vi
        .spyOn(Socket.prototype, 'connect')
        .mockImplementation(() => {
          throw new Error('Network forbidden');
        });
      const root = await fixture();
      await writeFile(join(root, 'needs.yaml'), yaml);
      await expect(prepareRulesetBundle(root, 'ruleset.yaml')).rejects.toThrow(
        'Remote',
      );
      expect(network).not.toHaveBeenCalled();
    },
  );
});
