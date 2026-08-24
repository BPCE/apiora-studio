import { describe, expect, it } from 'vitest';
import type { CheckProblem } from '@apiora/oas-diagnostics';

import {
  checkProblemMeta,
  groupCheckProblems,
  hasBlockingCheckProblems,
} from './oas-check-results.util';

const PROBLEMS: CheckProblem[] = [
  { severity: 'error', code: 'operation-operationId', message: 'Missing id', path: '#/paths/~1a/get' },
  { severity: 'warn', code: 'operation-summary', message: 'Missing summary', line: 12 },
  { severity: 'info', code: 'hint', message: 'FYI' },
];

describe('oas-check-results.util', () => {
  it('groups problems by severity', () => {
    const grouped = groupCheckProblems(PROBLEMS);
    expect(grouped.error).toHaveLength(1);
    expect(grouped.warn).toHaveLength(1);
    expect(grouped.info).toHaveLength(1);
  });

  it('treats errors and warnings as blocking', () => {
    expect(hasBlockingCheckProblems(PROBLEMS)).toBe(true);
    expect(hasBlockingCheckProblems(PROBLEMS.filter((problem) => problem.severity === 'info'))).toBe(
      false,
    );
  });

  it('prefers a line number in the meta label', () => {
    expect(checkProblemMeta(PROBLEMS[1]!)).toBe('operation-summary · L12');
  });
});
