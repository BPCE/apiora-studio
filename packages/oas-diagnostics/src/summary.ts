import type { LintSummary, OpenApiDiagnostic } from './types';

export const buildLintSummary = (
  diagnostics: OpenApiDiagnostic[],
): LintSummary => {
  const summary: LintSummary = { error: 0, warn: 0, info: 0, hint: 0 };
  for (const diagnostic of diagnostics) {
    summary[diagnostic.severity] += 1;
  }
  return summary;
};

export const hasLintErrors = (diagnostics: OpenApiDiagnostic[]): boolean =>
  diagnostics.some((diagnostic) => diagnostic.severity === 'error');
