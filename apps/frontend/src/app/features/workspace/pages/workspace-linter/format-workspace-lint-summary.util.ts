import type { ProjectLintResponse } from '@apiora/contracts';

export const formatWorkspaceLintSummary = (lint: ProjectLintResponse | null): string => {
  if (!lint?.lintedAt) {
    return 'Not linted yet';
  }

  const { error, warn } = lint.summary;
  if (error === 0 && warn === 0) {
    return 'No Spectral issues';
  }

  const errors = error === 1 ? '1 error' : `${error} errors`;
  const warnings = warn === 1 ? '1 warning' : `${warn} warnings`;
  return `${errors} · ${warnings}`;
};
