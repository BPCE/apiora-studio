import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

export const includesToken = (haystack: string, token: string): boolean =>
  haystack.includes(token);

export const buildLintHaystack = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): string => {
  const path = diagnostic.path.trim().toLowerCase();
  const code = diagnostic.code.trim().toLowerCase();
  const message = diagnostic.message.trim().toLowerCase();
  return `${path} ${code} ${message}`;
};

/** Prefer resolving from the diagnostic; fall back to a query-param hint from cross-step navigation. */
export const preferDiagnosticLintFieldId = <T extends string>(
  diagnostic: ProjectLintDiagnosticResponse | undefined,
  preferredFieldId: string,
  resolveFromDiagnostic: (value: ProjectLintDiagnosticResponse) => T | null,
): T | null => {
  if (diagnostic) {
    const resolved = resolveFromDiagnostic(diagnostic);
    if (resolved) {
      return resolved;
    }
  }

  return preferredFieldId ? (preferredFieldId as T) : null;
};
