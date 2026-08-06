import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

import {
  sortLintDiagnosticsByDefaultSeverity,
  sortLintDiagnosticsBySeverity,
} from './project-lint-display.util';

const diagnostic = (
  severity: ProjectLintDiagnosticResponse['severity'],
  code: string,
): ProjectLintDiagnosticResponse => ({
  severity,
  code,
  path: `#/${code}`,
  message: code,
});

describe('sortLintDiagnosticsBySeverity', () => {
  const diagnostics = [
    diagnostic('hint', 'info-rule'),
    diagnostic('error', 'error-rule'),
    diagnostic('warn', 'warn-rule'),
    diagnostic('error', 'error-rule-2'),
  ];

  it('keeps the original order in default mode', () => {
    expect(sortLintDiagnosticsBySeverity(diagnostics, 'default')).toEqual(diagnostics);
  });

  it('sorts from highest to lowest severity', () => {
    expect(
      sortLintDiagnosticsBySeverity(diagnostics, 'high-to-low').map((entry) => entry.code),
    ).toEqual(['error-rule', 'error-rule-2', 'warn-rule', 'info-rule']);
  });

  it('sorts from lowest to highest severity', () => {
    expect(
      sortLintDiagnosticsBySeverity(diagnostics, 'low-to-high').map((entry) => entry.code),
    ).toEqual(['info-rule', 'warn-rule', 'error-rule', 'error-rule-2']);
  });
});

describe('sortLintDiagnosticsByDefaultSeverity', () => {
  it('orders info, errors, then warnings', () => {
    const diagnostics = [
      diagnostic('warn', 'warn-rule'),
      diagnostic('error', 'error-rule'),
      diagnostic('hint', 'info-rule'),
      diagnostic('error', 'error-rule-2'),
    ];

    expect(sortLintDiagnosticsByDefaultSeverity(diagnostics).map((entry) => entry.code)).toEqual([
      'info-rule',
      'error-rule',
      'error-rule-2',
      'warn-rule',
    ]);
  });
});
