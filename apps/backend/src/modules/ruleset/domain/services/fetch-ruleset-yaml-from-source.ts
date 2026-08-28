import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  deriveGitHubRepoFromRawUrl,
  mainRulesetFileNameFromUrl,
} from '@apiora/oas-spectral';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';

const execFileAsync = promisify(execFile);

const DEFAULT_RULESET_FILE_CANDIDATES = [
  'main-ruleset.yaml',
  'rulesets/main-ruleset.yaml',
] as const;

export type FetchRulesetYamlInput = {
  sourceUrl: string;
  ref?: string;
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

const cloneAndReadRuleset = async (
  repoUrl: string,
  ref: string,
  fileCandidates: string[],
): Promise<string> => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'apiora-ruleset-'));
  try {
    await execFileAsync('git', [
      'clone',
      '--depth',
      '1',
      '--branch',
      ref,
      repoUrl,
      tempRoot,
    ]);

    for (const relative of fileCandidates) {
      try {
        const content = await readFile(join(tempRoot, relative), 'utf8');
        if (content.trim().length > 0) {
          return content;
        }
      } catch {
        // try next
      }
    }

    throw new RulesetValidationError(
      `Ruleset YAML not found in ${repoUrl} (ref ${ref}). Expected one of: ${fileCandidates.join(', ')}`,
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

/**
 * Resolve Spectral YAML from a public raw URL, or by cloning a private/internal Git repo.
 * Admin import: public raw URL, or Bitbucket / internal `.git` clone URL (+ optional ref).
 */
export const fetchRulesetYamlFromSource = async (
  input: FetchRulesetYamlInput,
): Promise<string> => {
  const sourceUrl = input.sourceUrl.trim();
  if (!sourceUrl) {
    throw new RulesetValidationError('sourceUrl is required');
  }

  if (sourceUrl.startsWith('file:')) {
    if (process.env.NODE_ENV !== 'test') {
      throw new RulesetValidationError(
        'file:// URLs are only allowed in tests',
      );
    }
    const content = await readFile(fileURLToPath(sourceUrl), 'utf8');
    if (!content.trim()) {
      throw new RulesetValidationError('Ruleset file is empty');
    }
    return content;
  }

  const ref = input.ref?.trim() || 'main';

  if (looksLikeGitCloneUrl(sourceUrl)) {
    return cloneAndReadRuleset(sourceUrl, ref, [
      ...DEFAULT_RULESET_FILE_CANDIDATES,
    ]);
  }

  if (/^https?:\/\//i.test(sourceUrl)) {
    try {
      const response = await fetch(sourceUrl, {
        redirect: 'follow',
        headers: { Accept: 'text/plain, text/yaml, application/yaml, */*' },
      });
      if (response.ok) {
        const text = await response.text();
        if (text.trim().length > 0) {
          return text;
        }
      }
    } catch {
      // Fall through to git clone for private hosts.
    }
  }

  const derived = deriveGitHubRepoFromRawUrl(sourceUrl);
  const repoUrl = derived?.repoUrl;
  const cloneRef = input.ref?.trim() || derived?.ref || 'main';

  if (!repoUrl) {
    throw new RulesetValidationError(
      'Unable to download ruleset. Use a public raw YAML URL, or a private Bitbucket / Git clone URL (.git).',
    );
  }

  let fileName: string;
  try {
    fileName = mainRulesetFileNameFromUrl(sourceUrl);
  } catch {
    fileName = 'main-ruleset.yaml';
  }

  return cloneAndReadRuleset(repoUrl, cloneRef, [
    fileName,
    `rulesets/${fileName}`,
    ...DEFAULT_RULESET_FILE_CANDIDATES,
  ]);
};
