import { yamlLineForPointer } from './yaml-line-for-pointer';

import type { CheckProblem, OpenApiDiagnostic } from './types';

const isDocumentRootLine = (line: number | undefined): boolean =>
  line == null || line <= 1;

/**
 * Attach or refine YAML editor positions using JSON Pointer -> line resolution.
 * Prefer Spectral ranges when they already point past the document root; otherwise
 * (or when missing) resolve from the pointer so deep paths are not stuck on L1.
 */
export const attachYamlPositions = (
  diagnostics: OpenApiDiagnostic[],
  rawYaml: string,
): OpenApiDiagnostic[] =>
  diagnostics.map((diagnostic) => {
    if (!diagnostic.path || diagnostic.path === '#') {
      return diagnostic;
    }

    const pointerLine = yamlLineForPointer(rawYaml, diagnostic.path);
    if (pointerLine == null) {
      return diagnostic;
    }

    const resolvedLine = pointerLine + 1;
    const spectralIsRoot = isDocumentRootLine(diagnostic.line);

    if (diagnostic.line != null && !spectralIsRoot && diagnostic.line !== resolvedLine) {
      // Trust a non-root Spectral range (more precise for inline values).
      return diagnostic;
    }

    if (diagnostic.line === resolvedLine && diagnostic.column != null) {
      return diagnostic;
    }

    return {
      ...diagnostic,
      line: resolvedLine,
      column: spectralIsRoot ? 1 : (diagnostic.column ?? 1),
    };
  });

export const checkProblemsToWorkbenchSeverity = (
  severity: CheckProblem['severity'],
): 'error' | 'warning' | 'info' => {
  if (severity === 'warn') {
    return 'warning';
  }
  return severity;
};
