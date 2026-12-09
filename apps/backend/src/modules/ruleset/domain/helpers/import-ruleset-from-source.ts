import { randomUUID } from 'node:crypto';
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { gitCloneShallow, resolveGitCloneUrl } from '@apiora/oas-spectral';

import type { RulesetGitSource } from '@apiora/oas-spectral';
import type { StoragePort } from '@shared/ports/storage.port';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';

export type ImportRulesetFromGitInput = {
  rulesetId: string;
  storageRoot: string;
  /** S3 source storage; filesystem imports retain their existing atomic rename protocol. */
  storage?: StoragePort;
  git: Omit<RulesetGitSource, 'entryPath'> & { entryPath?: string };
  /** Optional read token for private HTTPS clones (never persisted). */
  gitToken?: string;
};

export type ImportedRulesetBundle = {
  storageKey: string;
  content: string;
  finalizeStorage: () => Promise<void>;
  rollbackStorage: () => Promise<void>;
  git: {
    repoUrl: string;
    ref: string;
    entryPath: string;
    commitSha: string;
    syncedAt: Date;
  };
};

/** Common Spectral entry locations when the caller does not set entryPath. */
export const RULESET_ENTRY_CANDIDATES = [
  '.spectral.yaml',
  '.spectral.yml',
  'spectral.yaml',
  'spectral.yml',
  'spectral/ruleset.yaml',
  'spectral/ruleset.yml',
  'spectral/bundled.spectral.yml',
  'rulesets/main-ruleset.yaml',
  'rulesets/main-universal-ruleset.yaml',
  'main-ruleset.yaml',
] as const;

const SKIP_COPY_NAMES = new Set(['.git', 'node_modules', '.DS_Store']);
const SKIP_SCAN_DIRECTORIES = new Set(['.git', 'node_modules']);
const RULESET_ENTRY_EXTENSION_PATTERN = /\.(?:ya?ml|[cm]?js)$/i;
const RULESET_ENTRY_NAME_PATTERN = /(?:spectral|ruleset)/i;
const MAX_ENTRY_SCAN_DEPTH = 4;
const MAX_ENTRY_SCAN_FILES = 5_000;
export const MAX_RULESET_REPOSITORY_FILES = 10_000;
export const MAX_RULESET_REPOSITORY_BYTES = 50 * 1024 * 1024;

const normalizeEntryPath = (entryPath: string): string =>
  entryPath.replace(/^\/+/, '').replace(/\\/g, '/');

const isSupportedRulesetEntry = (entryPath: string): boolean =>
  RULESET_ENTRY_EXTENSION_PATTERN.test(entryPath);

const resolvePathInsideClone = (
  cloneRoot: string,
  entryPath: string,
): string | undefined => {
  const absoluteCloneRoot = resolve(cloneRoot);
  const absoluteEntryPath = resolve(absoluteCloneRoot, entryPath);
  const relativeEntryPath = relative(absoluteCloneRoot, absoluteEntryPath);

  if (
    relativeEntryPath === '' ||
    relativeEntryPath === '..' ||
    relativeEntryPath.startsWith(`..${sep}`)
  ) {
    return undefined;
  }

  return absoluteEntryPath;
};

const fileExistsNonEmpty = async (absPath: string): Promise<boolean> => {
  try {
    const content = await readFile(absPath, 'utf8');
    return content.trim().length > 0;
  } catch {
    return false;
  }
};

const findRulesetEntryCandidates = async (
  cloneRoot: string,
): Promise<string[]> => {
  const candidates: string[] = [];
  let scannedFiles = 0;

  const scanDirectory = async (
    absoluteDirectory: string,
    relativeDirectory: string,
    depth: number,
  ): Promise<void> => {
    if (depth > MAX_ENTRY_SCAN_DEPTH || scannedFiles >= MAX_ENTRY_SCAN_FILES) {
      return;
    }

    const entries = await readdir(absoluteDirectory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));

    for (const entry of entries) {
      if (scannedFiles >= MAX_ENTRY_SCAN_FILES) {
        return;
      }

      const relativePath = relativeDirectory
        ? `${relativeDirectory}/${entry.name}`
        : entry.name;
      const absolutePath = join(absoluteDirectory, entry.name);

      if (entry.isDirectory()) {
        if (!SKIP_SCAN_DIRECTORIES.has(entry.name)) {
          await scanDirectory(absolutePath, relativePath, depth + 1);
        }
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      scannedFiles += 1;
      if (
        isSupportedRulesetEntry(relativePath) &&
        RULESET_ENTRY_NAME_PATTERN.test(basename(relativePath)) &&
        (await fileExistsNonEmpty(absolutePath))
      ) {
        candidates.push(relativePath);
      }
    }
  };

  await scanDirectory(resolve(cloneRoot), '', 0);
  return candidates;
};

/**
 * Resolve the Spectral entry file inside a cloned repository.
 * Uses an explicit path when provided, otherwise scans well-known locations.
 */
export const resolveRulesetEntryPathInClone = async (
  cloneRoot: string,
  preferredEntryPath?: string,
): Promise<string> => {
  const preferred = preferredEntryPath?.trim();
  if (preferred) {
    const normalized = normalizeEntryPath(preferred);
    if (!isSupportedRulesetEntry(normalized)) {
      throw new RulesetValidationError(
        `Unsupported ruleset entry "${normalized}". Entry path must reference a YAML or JavaScript file (.yaml, .yml, .js, .mjs, or .cjs).`,
      );
    }

    const candidates = [
      normalized,
      normalized.startsWith('rulesets/')
        ? normalized
        : `rulesets/${normalized.split('/').pop()}`,
    ];

    for (const candidate of [...new Set(candidates)]) {
      const absoluteCandidate = resolvePathInsideClone(cloneRoot, candidate);
      if (absoluteCandidate && (await fileExistsNonEmpty(absoluteCandidate))) {
        return candidate;
      }
    }

    throw new RulesetValidationError(
      `Ruleset entry file not found at "${normalized}". Set entryPath to a YAML/JS ruleset inside the repository.`,
    );
  }

  for (const candidate of RULESET_ENTRY_CANDIDATES) {
    if (await fileExistsNonEmpty(join(cloneRoot, candidate))) {
      return candidate;
    }
  }

  const detectedCandidates = await findRulesetEntryCandidates(cloneRoot);
  if (detectedCandidates.length === 1) {
    return detectedCandidates[0];
  }

  if (detectedCandidates.length > 1) {
    throw new RulesetValidationError(
      `Multiple Spectral ruleset entry files were detected: ${detectedCandidates.join(', ')}. Set entryPath explicitly.`,
    );
  }

  throw new RulesetValidationError(
    'Could not auto-detect a Spectral ruleset entry file. Add a YAML/JavaScript ruleset whose filename contains "spectral" or "ruleset", or set entryPath explicitly.',
  );
};

const validateCloneTree = async (cloneRoot: string): Promise<void> => {
  let files = 0;
  let bytes = 0;

  const inspectDirectory = async (absoluteDirectory: string): Promise<void> => {
    const entries = await readdir(absoluteDirectory, { withFileTypes: true });

    for (const entry of entries) {
      if (SKIP_COPY_NAMES.has(entry.name)) {
        continue;
      }

      const absolutePath = join(absoluteDirectory, entry.name);
      if (entry.isSymbolicLink()) {
        throw new RulesetValidationError(
          `Ruleset repository contains an unsupported symbolic link: ${relative(cloneRoot, absolutePath)}`,
        );
      }
      if (entry.isDirectory()) {
        await inspectDirectory(absolutePath);
        continue;
      }
      if (!entry.isFile()) {
        throw new RulesetValidationError(
          `Ruleset repository contains an unsupported file type: ${relative(cloneRoot, absolutePath)}`,
        );
      }

      files += 1;
      if (files > MAX_RULESET_REPOSITORY_FILES) {
        throw new RulesetValidationError(
          `Ruleset repository exceeds the ${MAX_RULESET_REPOSITORY_FILES}-file limit.`,
        );
      }

      bytes += (await stat(absolutePath)).size;
      if (bytes > MAX_RULESET_REPOSITORY_BYTES) {
        throw new RulesetValidationError(
          `Ruleset repository exceeds the ${MAX_RULESET_REPOSITORY_BYTES / 1024 / 1024} MB size limit.`,
        );
      }
    }
  };

  await inspectDirectory(resolve(cloneRoot));
};

type CatalogStorageTransaction = {
  finalize: () => Promise<void>;
  rollback: () => Promise<void>;
};

const pathExists = async (absolutePath: string): Promise<boolean> => {
  try {
    await stat(absolutePath);
    return true;
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return false;
    }
    throw error;
  }
};

const removeDirectoryWithRetry = async (
  absolutePath: string,
): Promise<void> => {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await rm(absolutePath, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === maxAttempts) {
        throw error;
      }
      await delay(25 * 2 ** (attempt - 1));
    }
  }
};

const copyCloneIntoDirectory = async (
  cloneRoot: string,
  destination: string,
): Promise<void> => {
  await mkdir(destination, { recursive: true });

  const entries = await readdir(cloneRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_COPY_NAMES.has(entry.name)) {
      continue;
    }
    await cp(join(cloneRoot, entry.name), join(destination, entry.name), {
      recursive: true,
    });
  }
};

const replaceCatalogFromClone = async (
  cloneRoot: string,
  catalogAbs: string,
): Promise<CatalogStorageTransaction> => {
  await validateCloneTree(cloneRoot);
  await mkdir(dirname(catalogAbs), { recursive: true });

  const transactionId = randomUUID();
  const stagingAbs = `${catalogAbs}.import-${transactionId}`;
  const backupAbs = `${catalogAbs}.backup-${transactionId}`;
  let hadExistingCatalog = false;

  try {
    await copyCloneIntoDirectory(cloneRoot, stagingAbs);
    hadExistingCatalog = await pathExists(catalogAbs);
    if (hadExistingCatalog) {
      await rename(catalogAbs, backupAbs);
    }

    try {
      await rename(stagingAbs, catalogAbs);
    } catch (error) {
      if (hadExistingCatalog) {
        await rename(backupAbs, catalogAbs);
      }
      throw error;
    }
  } catch (error) {
    await rm(stagingAbs, { recursive: true, force: true }).catch(
      () => undefined,
    );
    throw error;
  }

  let settled = false;
  return {
    finalize: async () => {
      if (settled) {
        return;
      }
      await removeDirectoryWithRetry(backupAbs);
      settled = true;
    },
    rollback: async () => {
      if (settled) {
        return;
      }
      await removeDirectoryWithRetry(catalogAbs);
      if (hadExistingCatalog) {
        await rename(backupAbs, catalogAbs);
      }
      settled = true;
    },
  };
};

/**
 * Materialize a cloned Git repository into catalogue storage.
 * Copies the full working tree (minus .git / node_modules) so relative
 * `extends` resolve regardless of folder layout.
 */
export const importRulesetBundleFromCloneRoot = async (
  input: ImportRulesetFromGitInput,
  cloneRoot: string,
  commitSha: string,
  syncedAt: Date,
): Promise<ImportedRulesetBundle> => {
  const catalogPrefix = `catalog/rulesets-global/${input.rulesetId}${input.storage ? `/sources/${randomUUID()}` : ''}`;
  const catalogAbs = resolve(input.storageRoot, catalogPrefix);

  const entryPath = await resolveRulesetEntryPathInClone(
    cloneRoot,
    input.git.entryPath,
  );
  const storageKey = `${catalogPrefix}/${entryPath}`;
  const content = await readFile(join(cloneRoot, entryPath), 'utf8');

  if (!content.trim()) {
    throw new RulesetValidationError('Ruleset entry file is empty');
  }

  let storageTransaction: CatalogStorageTransaction;
  if (input.storage) {
    const storage = input.storage;
    await validateCloneTree(cloneRoot);
    await storage.writeDirectory(catalogPrefix, cloneRoot);
    let settled = false;
    storageTransaction = {
      finalize: () => {
        settled = true;
        return Promise.resolve();
      },
      rollback: async () => {
        if (settled) return;
        await storage.deletePrefix(catalogPrefix);
        settled = true;
      },
    };
  } else {
    storageTransaction = await replaceCatalogFromClone(cloneRoot, catalogAbs);
  }

  return {
    storageKey,
    content,
    finalizeStorage: storageTransaction.finalize,
    rollbackStorage: storageTransaction.rollback,
    git: {
      repoUrl: input.git.repoUrl,
      ref: input.git.ref,
      entryPath,
      commitSha,
      syncedAt,
    },
  };
};

/** Clone a Git repository and import it into catalogue storage. */
export const importRulesetFromGit = async (
  input: ImportRulesetFromGitInput,
): Promise<ImportedRulesetBundle> => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'apiora-ruleset-import-'));
  const syncedAt = new Date();

  try {
    const commitSha = await gitCloneShallow(
      resolveGitCloneUrl(input.git.repoUrl, input.gitToken),
      input.git.ref,
      tempRoot,
    );
    // Must await before finally runs: otherwise cleanup deletes the clone
    // while the working tree is still being copied.
    return await importRulesetBundleFromCloneRoot(
      input,
      tempRoot,
      commitSha,
      syncedAt,
    );
  } catch (error) {
    if (error instanceof RulesetValidationError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new RulesetValidationError(
      `Failed to import ruleset from Git: ${message}`,
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
  }
};
