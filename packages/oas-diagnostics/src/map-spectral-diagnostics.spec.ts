import { describe, expect, it } from 'vitest';

import {
  buildLintSummary,
  hasLintErrors,
  mapSpectralDiagnostics,
} from './index';

describe('mapSpectralDiagnostics', () => {
  it('maps spectral results to apiora diagnostics', () => {
    const diagnostics = mapSpectralDiagnostics([
      {
        code: 'operation-operationId',
        message: 'Operation must have "operationId".',
        severity: 0,
        path: ['paths', '/payments', 'get'],
      },
    ]);

    expect(diagnostics).toEqual([
      {
        severity: 'error',
        code: 'operation-operationId',
        path: '#/paths/~1payments/get',
        message: 'Operation must have "operationId".',
      },
    ]);
    expect(hasLintErrors(diagnostics)).toBe(true);
    expect(buildLintSummary(diagnostics)).toEqual({
      error: 1,
      warn: 0,
      info: 0,
      hint: 0,
    });
  });
});
