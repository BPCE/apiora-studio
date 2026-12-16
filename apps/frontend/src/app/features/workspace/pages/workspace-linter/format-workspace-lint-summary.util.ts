import {
  canDisplayProjectLint,
  projectLintStatusMessage,
} from '../../../projects/utils/lint/core/project-lint-display.util';
import type { ProjectLintResponse } from '@apiora/contracts';

export const formatWorkspaceLintSummary = (lint: ProjectLintResponse | null): string => {
  if (lint?.status && !canDisplayProjectLint(lint) && lint.status !== 'idle') {
    return projectLintStatusMessage(lint);
  }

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
