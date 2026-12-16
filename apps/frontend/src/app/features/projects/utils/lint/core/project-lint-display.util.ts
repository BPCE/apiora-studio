import type { ProblemSeverity } from '@apiora/angular-ui';
import type {
  LintSeverity,
  ProjectLintDiagnosticResponse,
  ProjectLintResponse,
} from '@apiora/contracts';

export type LinterSeverityFilter = 'error' | 'warn' | 'info';

export type LinterSeveritySortOrder = 'default' | 'high-to-low' | 'low-to-high';

export const LINTER_SEVERITY_FILTERS: LinterSeverityFilter[] = ['error', 'warn', 'info'];

export const PENDING_PROJECT_LINT_RESPONSE: ProjectLintResponse = {
  status: 'queued',
  lintedAt: null,
  hasErrors: false,
  summary: { error: 0, warn: 0, info: 0, hint: 0 },
  publicationId: null,
  requestedJobId: null,
  requestedGeneration: '0',
  total: 0,
  rulesetId: null,
};

const LINTER_SEVERITY_SORT_RANK: Record<LinterSeverityFilter, number> = {
  error: 0,
  warn: 1,
  info: 2,
};

/** Fixed PO order: info, then errors, then warnings. */
const LINTER_DEFAULT_SEVERITY_SORT_RANK: Record<LinterSeverityFilter, number> = {
  info: 0,
  error: 1,
  warn: 2,
};

export const lintSeverityToProblemSeverity = (severity: LintSeverity): ProblemSeverity => {
  if (severity === 'warn') {
    return 'warning';
  }

  if (severity === 'hint') {
    return 'info';
  }

  return severity;
};

export const lintSeverityToFilter = (severity: LintSeverity): LinterSeverityFilter => {
  if (severity === 'warn') {
    return 'warn';
  }

  if (severity === 'error') {
    return 'error';
  }

  return 'info';
};

export const lintDiagnosticKey = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'code' | 'path' | 'message'>,
): string => `${diagnostic.code}\0${diagnostic.path}\0${diagnostic.message}`;

export const lintDiagnosticsMatch = (
  left: Pick<ProjectLintDiagnosticResponse, 'code' | 'path' | 'message'> | null | undefined,
  right: Pick<ProjectLintDiagnosticResponse, 'code' | 'path' | 'message'> | null | undefined,
): boolean => {
  if (!left || !right) {
    return false;
  }

  return lintDiagnosticKey(left) === lintDiagnosticKey(right);
};

export const countLintIssues = (diagnostics: { severity: LintSeverity }[]): number =>
  diagnostics.length;

export const countLintIssuesBySeverity = (
  diagnostics: { severity: LintSeverity }[],
): Record<LinterSeverityFilter, number> => {
  const counts: Record<LinterSeverityFilter, number> = {
    error: 0,
    warn: 0,
    info: 0,
  };

  for (const diagnostic of diagnostics) {
    counts[lintSeverityToFilter(diagnostic.severity)] += 1;
  }

  return counts;
};

export const sortLintDiagnosticsBySeverity = (
  diagnostics: ProjectLintDiagnosticResponse[],
  order: LinterSeveritySortOrder,
): ProjectLintDiagnosticResponse[] => {
  if (order === 'default') {
    return diagnostics;
  }

  const sorted = [...diagnostics];
  sorted.sort((left, right) => {
    const leftRank = LINTER_SEVERITY_SORT_RANK[lintSeverityToFilter(left.severity)];
    const rightRank = LINTER_SEVERITY_SORT_RANK[lintSeverityToFilter(right.severity)];
    const diff = leftRank - rightRank;
    return order === 'high-to-low' ? diff : -diff;
  });

  return sorted;
};

export const sortLintDiagnosticsByDefaultSeverity = (
  diagnostics: ProjectLintDiagnosticResponse[],
): ProjectLintDiagnosticResponse[] => {
  const sorted = [...diagnostics];
  sorted.sort((left, right) => {
    const leftRank = LINTER_DEFAULT_SEVERITY_SORT_RANK[lintSeverityToFilter(left.severity)];
    const rightRank = LINTER_DEFAULT_SEVERITY_SORT_RANK[lintSeverityToFilter(right.severity)];
    return leftRank - rightRank;
  });

  return sorted;
};

export function isProjectLintPending(lint: ProjectLintResponse): boolean {
  return lint.status === 'queued' || lint.status === 'running';
}

/** Historical publications remain persisted, but only current complete results are visible. */
export function canDisplayProjectLint(lint: ProjectLintResponse): boolean {
  return Boolean(
    lint.publicationId &&
    lint.lintedAt &&
    !lint.stale &&
    (!lint.status || lint.status === 'succeeded') &&
    (!lint.quality || lint.quality === 'complete'),
  );
}

export function projectLintStatusMessage(lint: ProjectLintResponse): string {
  if (lint.status === 'degraded')
    return 'Analysis is partial. No complete result is available for this run.';

  if (lint.status === 'failed') return 'Analysis failed. Please try again.';

  if (lint.status === 'superseded' || (lint.stale && lint.status === 'succeeded'))
    return 'This analysis is outdated. No current result is available.';

  return lint.status === 'running' ? 'Analysis in progress…' : 'Analysis queued…';
}
