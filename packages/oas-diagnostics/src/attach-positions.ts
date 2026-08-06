import { yamlLineForPointer } from './yaml-line-for-pointer';

import type { CheckProblem, OpenApiDiagnostic } from './types';

export const attachYamlPositions = (
  diagnostics: OpenApiDiagnostic[],
  rawYaml: string,
): OpenApiDiagnostic[] =>
  diagnostics.map((diagnostic) => {
    if (!diagnostic.path || diagnostic.line != null) {
      return diagnostic;
    }

    const line = yamlLineForPointer(rawYaml, diagnostic.path);
    if (line == null) {
      return diagnostic;
    }

    return {
      ...diagnostic,
      line: line + 1,
      column: 1,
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
