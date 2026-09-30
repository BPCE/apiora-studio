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
        range: {
          start: { line: 11, character: 4 },
          end: { line: 11, character: 7 },
        },
      },
    ]);

    expect(diagnostics).toEqual([
      {
        severity: 'error',
        code: 'operation-operationId',
        path: '#/paths/~1payments/get',
        message: 'Operation must have "operationId".',
        line: 12,
        column: 5,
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

  it('ignores document-root ranges when the spectral path is deep', () => {
    const diagnostics = mapSpectralDiagnostics([
      {
        code: 'datatypes-upper-case-enums',
        message: 'Enums should be UPPERCASE',
        severity: 1,
        path: ['paths', '/orders', 'post', 'requestBody'],
        range: {
          start: { line: 0, character: 0 },
          end: { line: 0, character: 14 },
        },
      },
    ]);

    expect(diagnostics[0]?.line).toBeUndefined();
    expect(diagnostics[0]?.column).toBeUndefined();
  });
});
