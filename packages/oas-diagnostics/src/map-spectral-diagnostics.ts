import { spectralPathToJsonPointer } from './spectral-path-to-json-pointer';

import type { DiagnosticSeverity, OpenApiDiagnostic } from './types';

type SpectralSeverity = 0 | 1 | 2 | 3;

export interface SpectralDiagnosticLike {
  code?: string | number;
  message?: string;
  severity?: number;
  path?: Array<string | number>;
  /** LSP-style range from Spectral (0-based line/character). */
  range?: {
    start?: { line?: number; character?: number };
    end?: { line?: number; character?: number };
  };
}

const mapSeverity = (severity: number | undefined): DiagnosticSeverity => {
  const value = severity as SpectralSeverity;
  if (value === 0) {
    return 'error';
  }
  if (value === 1) {
    return 'warn';
  }
  if (value === 2) {
    return 'info';
  }
  return 'hint';
};

const mapPosition = (
  range: SpectralDiagnosticLike['range'],
  path: Array<string | number>,
): Pick<OpenApiDiagnostic, 'line' | 'column'> => {
  const start = range?.start;
  if (start?.line == null || start.line < 0) {
    return {};
  }

  // Document-root ranges with a deep path are usually unusable (common with some
  // function rules). Leave line unset so attachYamlPositions can resolve via pointer.
  const isRootRange = start.line === 0 && (start.character ?? 0) === 0;
  if (isRootRange && path.length > 0) {
    return {};
  }

  return {
    line: start.line + 1,
    column: Math.max(1, (start.character ?? 0) + 1),
  };
};

export const mapSpectralDiagnostics = (
  results: SpectralDiagnosticLike[],
): OpenApiDiagnostic[] =>
  results.map((result) => {
    const path = result.path ?? [];
    return {
      severity: mapSeverity(result.severity),
      code: String(result.code ?? 'unknown'),
      path: spectralPathToJsonPointer(path),
      message: String(result.message ?? ''),
      ...mapPosition(result.range, path),
    };
  });
