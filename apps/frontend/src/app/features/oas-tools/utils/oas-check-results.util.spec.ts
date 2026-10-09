import { describe, expect, it } from 'vitest';
import type { CheckProblem } from '@apiora/oas-diagnostics';

import {
  checkProblemMeta,
  enrichCheckProblemsWithYamlLines,
  filterCheckProblems,
  groupCheckProblems,
  hasBlockingCheckProblems,
} from './oas-check-results.util';

const PROBLEMS: CheckProblem[] = [
  { severity: 'error', code: 'operation-operationId', message: 'Missing id', path: '#/paths/~1a/get' },
  { severity: 'warn', code: 'operation-summary', message: 'Missing summary', line: 12 },
  { severity: 'info', code: 'hint', message: 'FYI' },
];

const YAML = `openapi: 3.0.3
paths:
  /a:
    get:
      responses:
        "200":
          description: ok
`;

describe('oas-check-results.util', () => {
  it('groups problems by severity', () => {
    const grouped = groupCheckProblems(PROBLEMS);
    expect(grouped.error).toHaveLength(1);
    expect(grouped.warn).toHaveLength(1);
    expect(grouped.info).toHaveLength(1);
  });

  it('filters problems by severity', () => {
    expect(filterCheckProblems(PROBLEMS, null)).toHaveLength(3);
    expect(filterCheckProblems(PROBLEMS, 'warn').map((problem) => problem.code)).toEqual([
      'operation-summary',
    ]);
  });

  it('enriches missing or L1 lines from the YAML pointer', () => {
    const enriched = enrichCheckProblemsWithYamlLines(
      [
        {
          severity: 'warn',
          code: 'x',
          message: 'msg',
          path: '#/paths/~1a/get/responses/200',
          line: 1,
          column: 1,
        },
      ],
      YAML,
    );
    expect(enriched[0]?.line).toBe(6);
  });

  it('skips line enrichment on large YAML to keep the UI responsive', () => {
    const largeYaml = `${'x: 1\n'.repeat(60_000)}paths:\n  /a:\n    get:\n      responses:\n        "200":\n          description: ok\n`;
    const input = [
      {
        severity: 'warn' as const,
        code: 'x',
        message: 'msg',
        path: '#/paths/~1a/get',
        line: 1,
        column: 1,
      },
    ];
    expect(enrichCheckProblemsWithYamlLines(input, largeYaml)).toEqual(input);
  });

  it('treats errors and warnings as blocking', () => {
    expect(hasBlockingCheckProblems(PROBLEMS)).toBe(true);
    expect(hasBlockingCheckProblems(PROBLEMS.filter((problem) => problem.severity === 'info'))).toBe(
      false,
    );
  });

  it('prefers a line number in the meta label', () => {
    expect(checkProblemMeta(PROBLEMS[1]!)).toBe('L12 · operation-summary');
    expect(checkProblemMeta(PROBLEMS[0]!)).toBe(
      'operation-operationId · #/paths/~1a/get',
    );
  });
});
