import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { gitCloneShallow } from '@apiora/oas-spectral';

import type { RulesetGitSource } from '@apiora/oas-spectral';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';

export type ImportRulesetFromGitInput = {
  rulesetId: string;
  storageRoot: string;
  git: Omit<RulesetGitSource, 'entryPath'> & { entryPath?: string };
};

export type ImportRulesetFromFileInput = {
  rulesetId: string;
  storageRoot: string;
  sourceUrl: string;
};

export type ImportedRulesetBundle = {
  storageKey: string;
  content: string;
  catalogPrefix: string;
  git: {
    repoUrl: string;
    ref: string;
    entryPath: string;
    commitSha: string;
    syncedAt: Date;
  };
};

export type ImportedRulesetFile = {
  storageKey: string;
  content: string;
  catalogPrefix: string;
  git: null;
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

const normalizeEntryPath = (entryPath: string): string =>
  entryPath.replace(/^\/+/, '').replace(/\\/g, '/');

const fileExistsNonEmpty = async (absPath: string): Promise<boolean> => {
  try {
    const content = await readFile(absPath, 'utf8');
    return content.trim().length > 0;
  } catch {
    return false;
  }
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
    const candidates = [
      normalized,
      normalized.startsWith('rulesets/')
        ? normalized
        : `rulesets/${normalized.split('/').pop()}`,
    ];

    for (const candidate of [...new Set(candidates)]) {
      if (await fileExistsNonEmpty(join(cloneRoot, candidate))) {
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

  throw new RulesetValidationError(
    `Could not auto-detect a Spectral ruleset entry file. Tried: ${RULESET_ENTRY_CANDIDATES.join(', ')}. Set entryPath explicitly.`,
  );
};

const copyCloneIntoCatalog = async (
  cloneRoot: string,
  catalogAbs: string,
): Promise<void> => {
  await rm(catalogAbs, { recursive: true, force: true });
  await mkdir(catalogAbs, { recursive: true });

  const entries = await readdir(cloneRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_COPY_NAMES.has(entry.name)) {
      continue;
    }
    await cp(join(cloneRoot, entry.name), join(catalogAbs, entry.name), {
      recursive: true,
    });
  }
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
  const catalogPrefix = `catalog/rulesets-global/${input.rulesetId}`;
  const catalogAbs = resolve(input.storageRoot, catalogPrefix);

  const entryPath = await resolveRulesetEntryPathInClone(
    cloneRoot,
    input.git.entryPath,
  );

  await copyCloneIntoCatalog(cloneRoot, catalogAbs);

  const storageKey = `${catalogPrefix}/${entryPath}`;
  const content = await readFile(
    resolve(input.storageRoot, storageKey),
    'utf8',
  );

  if (!content.trim()) {
    throw new RulesetValidationError('Ruleset entry file is empty');
  }

  return {
    storageKey,
    content,
    catalogPrefix,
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
      input.git.repoUrl,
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

/** Test-only single-file import (file:// URLs). No Git metadata is persisted. */
export const importRulesetFromFileUrl = async (
  input: ImportRulesetFromFileInput,
): Promise<ImportedRulesetFile> => {
  const sourceUrl = input.sourceUrl.trim();
  if (!sourceUrl.startsWith('file:')) {
    throw new RulesetValidationError('Expected a file:// URL');
  }
  if (process.env.NODE_ENV !== 'test') {
    throw new RulesetValidationError('file:// URLs are only allowed in tests');
  }

  const content = await readFile(fileURLToPath(sourceUrl), 'utf8');
  if (!content.trim()) {
    throw new RulesetValidationError('Ruleset file is empty');
  }

  const catalogPrefix = `catalog/rulesets-global/${input.rulesetId}`;
  const storageKey = `${catalogPrefix}/ruleset.yaml`;
  const filePath = resolve(input.storageRoot, storageKey);

  await rm(resolve(input.storageRoot, catalogPrefix), {
    recursive: true,
    force: true,
  });
  await mkdir(resolve(filePath, '..'), { recursive: true });
  await writeFile(filePath, content, 'utf8');

  return { storageKey, content, catalogPrefix, git: null };
};
