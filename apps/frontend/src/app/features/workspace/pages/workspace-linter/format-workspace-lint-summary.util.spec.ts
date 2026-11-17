import { randomUUID } from 'node:crypto';

import type { ProjectLintResponse } from '@apiora/contracts';

import { formatWorkspaceLintSummary } from './format-workspace-lint-summary.util';

const PUBLISHED_LINT_JOB_ID = randomUUID();

const lint = (partial: Partial<ProjectLintResponse>): ProjectLintResponse => ({
  lintedAt: '2026-01-01T00:00:00.000Z',
  hasErrors: false,
  summary: { error: 0, warn: 0, info: 0, hint: 0 },
  publicationId: PUBLISHED_LINT_JOB_ID,
  requestedJobId: null,
  requestedGeneration: '1',
  total: 0,
  rulesetId: null,
  ...partial,
});

describe('formatWorkspaceLintSummary', () => {
  it('labels a missing or pending run', () => {
    expect(formatWorkspaceLintSummary(null)).toBe('Not linted yet');
    expect(formatWorkspaceLintSummary(lint({ lintedAt: null }))).toBe('Not linted yet');
  });

  it('labels a clean Spectral run', () => {
    expect(formatWorkspaceLintSummary(lint({ lintedAt: '2026-08-25T10:00:00.000Z' }))).toBe(
      'No Spectral issues',
    );
  });

  it('uses singular and plural counts', () => {
    expect(
      formatWorkspaceLintSummary(
        lint({ hasErrors: true, summary: { error: 1, warn: 1, info: 0, hint: 0 } }),
      ),
    ).toBe('1 error · 1 warning');
    expect(
      formatWorkspaceLintSummary(
        lint({ hasErrors: true, summary: { error: 2, warn: 3, info: 1, hint: 0 } }),
      ),
    ).toBe('2 errors · 3 warnings');
  });
});
