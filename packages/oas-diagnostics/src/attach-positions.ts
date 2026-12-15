import { createYamlPositionResolver } from './yaml-position-resolver';
import type { YamlPositionResolver } from './yaml-position-resolver';

import type { CheckProblem, OpenApiDiagnostic } from './types';

const isDocumentRootLine = (line: number | undefined): boolean => line == null || line <= 1;

/**
 * Attach or refine YAML editor positions using JSON Pointer -> line resolution.
 * Prefer Spectral ranges when they already point past the document root; otherwise
 * (or when missing) resolve from the pointer so deep paths are not stuck on L1.
 */
export const attachYamlPositions = (
  diagnostics: OpenApiDiagnostic[],
  rawYaml: string,
  sourceResolver?: YamlPositionResolver,
): OpenApiDiagnostic[] => {
  let resolveLine = sourceResolver;
  return diagnostics.map((diagnostic) => {
    if (!diagnostic.path || diagnostic.path === '#') {
      return diagnostic;
    }

    if (diagnostic.line != null && diagnostic.line > 1 && diagnostic.column != null)
      return diagnostic;
    resolveLine ??= createYamlPositionResolver(rawYaml);
    const pointerLine = resolveLine(diagnostic.path);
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
};

export const checkProblemsToWorkbenchSeverity = (
  severity: CheckProblem['severity'],
): 'error' | 'warning' | 'info' => {
  if (severity === 'warn') {
    return 'warning';
  }
  return severity;
};
