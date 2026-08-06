import { spectralPathToJsonPointer } from './spectral-path-to-json-pointer';

import type { DiagnosticSeverity, OpenApiDiagnostic } from './types';

type SpectralSeverity = 0 | 1 | 2 | 3;

export interface SpectralDiagnosticLike {
  code?: string | number;
  message?: string;
  severity?: number;
  path?: Array<string | number>;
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

export const mapSpectralDiagnostics = (
  results: SpectralDiagnosticLike[],
): OpenApiDiagnostic[] =>
  results.map((result) => ({
    severity: mapSeverity(result.severity),
    code: String(result.code ?? 'unknown'),
    path: spectralPathToJsonPointer(result.path ?? []),
    message: String(result.message ?? ''),
  }));
