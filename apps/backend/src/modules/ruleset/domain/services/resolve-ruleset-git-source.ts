import { stripGitCredentialsFromUrl } from '@apiora/oas-spectral';

import type { RulesetGitSource } from '@apiora/oas-spectral';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';

export type ResolveRulesetGitSourceInput = {
  repoUrl?: string;
  ref?: string;
  entryPath?: string;
};

const normalizeEntryPath = (entryPath: string): string =>
  entryPath.replace(/^\/+/, '');

/** Resolve structured Git source from explicit repository fields. */
export const resolveRulesetGitSource = (
  input: ResolveRulesetGitSourceInput,
): RulesetGitSource => {
  const repoUrl = input.repoUrl?.trim();
  if (!repoUrl) {
    throw new RulesetValidationError(
      'Repository URL is required (HTTPS clone URL).',
    );
  }

  let protocol: string;
  try {
    protocol = new URL(repoUrl).protocol;
  } catch {
    throw new RulesetValidationError(
      'Repository URL must be a valid HTTPS clone URL.',
    );
  }
  const isTestFileUrl = process.env.NODE_ENV === 'test' && protocol === 'file:';
  if (protocol !== 'https:' && !isTestFileUrl) {
    throw new RulesetValidationError(
      'Repository URL must use HTTPS. Other protocols are not allowed.',
    );
  }

  const entryPath = input.entryPath?.trim();

  return {
    repoUrl: stripGitCredentialsFromUrl(repoUrl),
    ref: input.ref?.trim() || 'main',
    ...(entryPath ? { entryPath: normalizeEntryPath(entryPath) } : {}),
  };
};
