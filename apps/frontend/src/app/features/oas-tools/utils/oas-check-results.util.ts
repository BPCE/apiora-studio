import type { CheckProblem } from '@apiora/oas-diagnostics';
import type { ProblemSeverity } from '@apiora/angular-ui';

export type CheckProblemGroup = 'error' | 'warn' | 'info';

export const CHECK_PROBLEM_GROUPS: ReadonlyArray<{
  id: CheckProblemGroup;
  label: string;
  icon: string;
}> = [
  { id: 'error', label: 'Errors', icon: 'ph-x-circle' },
  { id: 'warn', label: 'Warnings', icon: 'ph-warning' },
  { id: 'info', label: 'Info', icon: 'ph-info' },
];

export function groupCheckProblems(problems: CheckProblem[]): Record<CheckProblemGroup, CheckProblem[]> {
  return {
    error: problems.filter((problem) => problem.severity === 'error'),
    warn: problems.filter((problem) => problem.severity === 'warn'),
    info: problems.filter((problem) => problem.severity === 'info'),
  };
}

export function checkProblemToUiSeverity(severity: CheckProblem['severity']): ProblemSeverity {
  return severity === 'warn' ? 'warning' : severity;
}

export function checkProblemMeta(problem: CheckProblem): string {
  const location = problem.line != null ? `L${problem.line}` : problem.path || 'Global';
  return `${problem.code} · ${location}`;
}

export function hasBlockingCheckProblems(problems: CheckProblem[]): boolean {
  return problems.some((problem) => problem.severity === 'error' || problem.severity === 'warn');
}
