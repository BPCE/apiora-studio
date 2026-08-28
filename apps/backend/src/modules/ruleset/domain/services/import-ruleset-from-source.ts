import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import {
  deriveGitHubRepoFromRawUrl,
  mainRulesetFileNameFromUrl,
} from '@apiora/oas-spectral';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';

import { fetchRulesetYamlFromSource } from './fetch-ruleset-yaml-from-source';

const execFileAsync = promisify(execFile);

const DEFAULT_RULESET_FILE_CANDIDATES = [
  'main-ruleset.yaml',
  'main-universal-ruleset.yaml',
  'rulesets/main-ruleset.yaml',
] as const;

export type ImportRulesetFromSourceInput = {
  rulesetId: string;
  storageRoot: string;
  sourceUrl: string;
  ref?: string;
};

export type ImportedRulesetBundle = {
  storageKey: string;
  content: string;
  catalogPrefix: string;
};

/** True for private Bitbucket / internal Git clone URLs (not a raw YAML file). */
const looksLikeGitCloneUrl = (url: string): boolean => {
  try {
    const { pathname } = new URL(url);
    if (/\.ya?ml$/i.test(pathname)) {
      return false;
    }
    const lower = pathname.toLowerCase();
    return lower.endsWith('.git') || lower.includes('/scm/');
  } catch {
    return false;
  }
};

const gitClone = async (
  repoUrl: string,
  ref: string,
  targetDir: string,
): Promise<void> => {
  await execFileAsync('git', [
    'clone',
    '--depth',
    '1',
    '--branch',
    ref,
    repoUrl,
    targetDir,
  ]);
};

const resolvePreferredEntryFileName = (
  sourceUrl: string,
  isGitCloneUrl: boolean,
): string => {
  if (isGitCloneUrl) {
    return 'main-ruleset.yaml';
  }
  try {
    return mainRulesetFileNameFromUrl(sourceUrl);
  } catch {
    return 'main-ruleset.yaml';
  }
};

const resolveEntryFileName = async (
  rulesetsDir: string,
  preferredFileName: string,
): Promise<string> => {
  const candidates = [
    preferredFileName,
    ...DEFAULT_RULESET_FILE_CANDIDATES.map((relative) =>
      relative.replace(/^rulesets\//, ''),
    ),
  ];

  for (const fileName of [...new Set(candidates)]) {
    try {
      const content = await readFile(join(rulesetsDir, fileName), 'utf8');
      if (content.trim().length > 0) {
        return fileName;
      }
    } catch {
      // try next candidate
    }
  }

  throw new RulesetValidationError(
    `Ruleset entry file not found. Expected one of: ${[...new Set(candidates)].join(', ')}`,
  );
};

export const importRulesetBundleFromCloneRoot = async (
  input: ImportRulesetFromSourceInput,
  cloneRoot: string,
  preferredEntryFileName: string,
): Promise<ImportedRulesetBundle> => {
  const catalogPrefix = `catalog/rulesets-global/${input.rulesetId}`;
  const catalogAbs = resolve(input.storageRoot, catalogPrefix);
  const rulesetsSrc = join(cloneRoot, 'rulesets');

  await rm(catalogAbs, { recursive: true, force: true });
  await mkdir(catalogAbs, { recursive: true });

  try {
    await cp(rulesetsSrc, join(catalogAbs, 'rulesets'), { recursive: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new RulesetValidationError(
      `Ruleset repository is missing a rulesets/ directory: ${message}`,
    );
  }

  const entryFileName = await resolveEntryFileName(
    join(catalogAbs, 'rulesets'),
    preferredEntryFileName,
  );
  const storageKey = `${catalogPrefix}/rulesets/${entryFileName}`;
  const content = await readFile(
    resolve(input.storageRoot, storageKey),
    'utf8',
  );

  if (!content.trim()) {
    throw new RulesetValidationError('Ruleset entry file is empty');
  }

  return { storageKey, content, catalogPrefix };
};

/**
 * Import a Spectral ruleset into catalogue storage.
 * Git-backed sources clone the repository and copy the full rulesets/ tree so
 * relative `extends` paths resolve (e.g. BPCE main-universal-ruleset.yaml).
 */
export const importRulesetFromSource = async (
  input: ImportRulesetFromSourceInput,
): Promise<ImportedRulesetBundle> => {
  const sourceUrl = input.sourceUrl.trim();
  if (!sourceUrl) {
    throw new RulesetValidationError('sourceUrl is required');
  }

  const catalogPrefix = `catalog/rulesets-global/${input.rulesetId}`;
  const ref = input.ref?.trim() || 'main';
  const isGitCloneUrl = looksLikeGitCloneUrl(sourceUrl);
  const derived = deriveGitHubRepoFromRawUrl(sourceUrl);
  const repoUrl = isGitCloneUrl ? sourceUrl : derived?.repoUrl;
  const cloneRef = isGitCloneUrl
    ? ref
    : input.ref?.trim() || derived?.ref || 'main';

  if (repoUrl) {
    const tempRoot = await mkdtemp(join(tmpdir(), 'apiora-ruleset-import-'));
    try {
      await gitClone(repoUrl, cloneRef, tempRoot);
      return importRulesetBundleFromCloneRoot(
        input,
        tempRoot,
        resolvePreferredEntryFileName(sourceUrl, isGitCloneUrl),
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
      await rm(tempRoot, { recursive: true, force: true }).catch(
        () => undefined,
      );
    }
  }

  const content = await fetchRulesetYamlFromSource({
    sourceUrl,
    ref: input.ref,
  });
  const storageKey = `${catalogPrefix}/ruleset.yaml`;
  const filePath = resolve(input.storageRoot, storageKey);
  await rm(resolve(input.storageRoot, catalogPrefix), {
    recursive: true,
    force: true,
  });
  await mkdir(resolve(filePath, '..'), { recursive: true });
  await writeFile(filePath, content, 'utf8');

  return { storageKey, content, catalogPrefix };
};
