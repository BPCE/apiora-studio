import type { CheckProblem, YamlPositionResolver } from '@apiora/oas-diagnostics';
import { createYamlPositionResolver } from '@apiora/oas-diagnostics';
import type { ProblemSeverity } from '@apiora/angular-ui';

export type CheckProblemGroup = 'error' | 'warn' | 'info';

export const CHECK_PROBLEM_SEVERITY_FILTERS: CheckProblemGroup[] = ['error', 'warn', 'info'];

export const CHECK_PROBLEM_GROUPS: ReadonlyArray<{
  id: CheckProblemGroup;
  label: string;
  icon: string;
}> = [
  { id: 'error', label: 'Errors', icon: 'ph-x-circle' },
  { id: 'warn', label: 'Warnings', icon: 'ph-warning' },
  { id: 'info', label: 'Info', icon: 'ph-info' },
];

export function groupCheckProblems(
  problems: CheckProblem[],
): Record<CheckProblemGroup, CheckProblem[]> {
  return {
    error: problems.filter((problem) => problem.severity === 'error'),
    warn: problems.filter((problem) => problem.severity === 'warn'),
    info: problems.filter((problem) => problem.severity === 'info'),
  };
}

export function filterCheckProblems(
  problems: CheckProblem[],
  severity: CheckProblemGroup | null,
): CheckProblem[] {
  if (!severity) {
    return problems;
  }
  return problems.filter((problem) => problem.severity === severity);
}

/** Soft ceiling — full pointer scans on huge YAML freeze the browser tab. */
export const OAS_CHECK_LINE_ENRICH_MAX_YAML_CHARS = 100_000;
export const OAS_CHECK_LINE_ENRICH_MAX_PROBLEMS = 250;

/** Refine L1 / missing lines from the JSON pointer when the YAML source is available. */
export function enrichCheckProblemsWithYamlLines(
  problems: CheckProblem[],
  yaml: string,
): CheckProblem[] {
  if (!yaml.trim() || problems.length === 0) {
    return problems;
  }

  if (
    yaml.length >= OAS_CHECK_LINE_ENRICH_MAX_YAML_CHARS ||
    problems.length > OAS_CHECK_LINE_ENRICH_MAX_PROBLEMS
  ) {
    return problems;
  }

  let resolveLine: YamlPositionResolver | undefined;

  return problems.map((problem) => {
    if (problem.line != null && problem.line > 1) {
      return problem;
    }
    if (!problem.path || problem.path === '#') {
      return problem;
    }

    const zeroBased = (resolveLine ??= createYamlPositionResolver(yaml))(problem.path);
    if (zeroBased == null) {
      return problem;
    }

    return {
      ...problem,
      line: zeroBased + 1,
      column: problem.column && problem.line != null && problem.line > 1 ? problem.column : 1,
    };
  });
}

export function checkSeverityFilterLabel(severity: CheckProblemGroup): string {
  if (severity === 'error') {
    return 'Filter errors';
  }
  if (severity === 'warn') {
    return 'Filter warnings';
  }
  return 'Filter info';
}

export function checkSeverityFilterTitle(severity: CheckProblemGroup): string {
  if (severity === 'error') {
    return 'Errors';
  }
  if (severity === 'warn') {
    return 'Warnings';
  }
  return 'Info';
}

export function checkProblemToUiSeverity(severity: CheckProblem['severity']): ProblemSeverity {
  return severity === 'warn' ? 'warning' : severity;
}

export function checkProblemMeta(problem: CheckProblem): string {
  const parts: string[] = [];
  if (problem.line != null) {
    parts.push(`L${problem.line}`);
  }
  parts.push(problem.code);
  if (problem.path) {
    parts.push(problem.path);
  } else if (problem.line == null) {
    parts.push('Global');
  }
  return parts.join(' · ');
}

export function hasBlockingCheckProblems(problems: CheckProblem[]): boolean {
  return problems.some((problem) => problem.severity === 'error' || problem.severity === 'warn');
}
