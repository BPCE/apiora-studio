import { deriveRulesetGitSourceFromUrl } from '@apiora/oas-spectral';

import type { RulesetGitSource } from '@apiora/oas-spectral';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';

export type ResolveRulesetGitSourceInput = {
  repoUrl?: string;
  ref?: string;
  entryPath?: string;
  sourceUrl?: string;
};

const normalizeEntryPath = (entryPath: string): string =>
  entryPath.replace(/^\/+/, '');

/** Resolve structured Git source from explicit fields or a convenience URL. */
export const resolveRulesetGitSource = (
  input: ResolveRulesetGitSourceInput,
): RulesetGitSource | null => {
  const repoUrl = input.repoUrl?.trim();
  const entryPath = input.entryPath?.trim();
  const sourceUrl = input.sourceUrl?.trim();

  if (repoUrl) {
    return {
      repoUrl,
      ref: input.ref?.trim() || 'main',
      ...(entryPath ? { entryPath: normalizeEntryPath(entryPath) } : {}),
    };
  }

  if (sourceUrl?.startsWith('file:')) {
    return null;
  }

  if (sourceUrl) {
    const derived = deriveRulesetGitSourceFromUrl(sourceUrl, input.ref);
    if (!derived) {
      throw new RulesetValidationError(
        'Unable to derive Git source from sourceUrl. Provide repoUrl (and optional entryPath) explicitly.',
      );
    }
    return {
      ...derived,
      ...(entryPath ? { entryPath: normalizeEntryPath(entryPath) } : {}),
    };
  }

  return null;
};
