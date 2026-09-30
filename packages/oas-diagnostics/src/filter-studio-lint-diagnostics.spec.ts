import { describe, expect, it } from 'vitest';

import {
  filterStudioLintDiagnostics,
  filterOasCheckDiagnostics,
  isApioraCustomLintCode,
} from './filter-studio-lint-diagnostics';
import type { OpenApiDiagnostic } from './types';

const diagnostic = (
  severity: OpenApiDiagnostic['severity'],
  code: string,
): OpenApiDiagnostic => ({
  severity,
  code,
  path: '#/components/schemas/Model1',
  message: 'Example message',
});

describe('isApioraCustomLintCode', () => {
  it('matches Apiora custom rule codes', () => {
    expect(isApioraCustomLintCode('apiora-needs-whos-required')).toBe(true);
  });

  it('rejects generic Spectral rule codes', () => {
    expect(isApioraCustomLintCode('schema-object-suspicious')).toBe(false);
  });
});

describe('filterStudioLintDiagnostics', () => {
  it('keeps errors and warnings', () => {
    const input = [
      diagnostic('error', 'info-name-defined'),
      diagnostic('warn', 'operation-description'),
    ];

    expect(filterStudioLintDiagnostics(input)).toEqual(input);
  });

  it('drops generic info and hint diagnostics', () => {
    const input = [
      diagnostic('info', 'schema-object-suspicious'),
      diagnostic('hint', 'some-oas-hint'),
    ];

    expect(filterStudioLintDiagnostics(input)).toEqual([]);
  });

  it('keeps info diagnostics from Apiora custom rules', () => {
    const input = [
      diagnostic('info', 'schema-object-suspicious'),
      diagnostic('info', 'apiora-needs-whos-required'),
      diagnostic('info', 'apiora-needs-what-required'),
      diagnostic('info', 'apiora-needs-complete-row-required'),
    ];

    expect(filterStudioLintDiagnostics(input).map((entry) => entry.code)).toEqual([
      'apiora-needs-whos-required',
      'apiora-needs-what-required',
      'apiora-needs-complete-row-required',
    ]);
  });
});

describe('filterOasCheckDiagnostics', () => {
  it('drops Apiora journey needs rules and keeps OAS diagnostics', () => {
    const input = [
      diagnostic('error', 'operation-operationId'),
      diagnostic('warn', 'datatypes-upper-case-enums'),
      diagnostic('info', 'apiora-needs-whos-required'),
      diagnostic('info', 'apiora-needs-what-required'),
      diagnostic('info', 'apiora-needs-complete-row-required'),
      diagnostic('info', 'apiora-needs-whats-item-valid'),
    ];

    expect(filterOasCheckDiagnostics(input).map((entry) => entry.code)).toEqual([
      'operation-operationId',
      'datatypes-upper-case-enums',
    ]);
  });
});
