import type { CheckProblem } from '@apiora/oas-diagnostics';
import { checkOpenApi } from '@apiora/oas-parser';

import { resolveOasCheckRuleset, type OasCheckRulesetId } from './rulesets';
import { runStyleChecks } from './style-checks';

export interface OasCheckSummary {
  error: number;
  warn: number;
  info: number;
}

export interface OasCheckResult {
  ok: boolean;
  parseOk: boolean;
  problems: CheckProblem[];
  summary: OasCheckSummary;
}

const summarize = (problems: CheckProblem[]): OasCheckSummary => {
  const summary: OasCheckSummary = { error: 0, warn: 0, info: 0 };
  for (const problem of problems) {
    summary[problem.severity] += 1;
  }
  return summary;
};

const emptySpecProblem = (): CheckProblem => ({
  severity: 'error',
  code: 'empty-spec',
  message: 'Paste an OpenAPI spec before validating.',
});

export const checkOpenApiWithRuleset = (
  content: string,
  rulesetId: OasCheckRulesetId | string = 'bpce-strict',
): OasCheckResult => {
  if (!content.trim()) {
    const problems = [emptySpecProblem()];
    return { ok: false, parseOk: false, problems, summary: summarize(problems) };
  }

  const parsed = checkOpenApi(content, { level: 'structural' });
  if (!parsed.document) {
    return {
      ok: false,
      parseOk: false,
      problems: parsed.problems,
      summary: summarize(parsed.problems),
    };
  }

  const styleProblems = parsed.ok
    ? runStyleChecks(parsed.document, content, resolveOasCheckRuleset(rulesetId))
    : [];
  const problems = [...parsed.problems, ...styleProblems];
  const summary = summarize(problems);

  return {
    ok: summary.error === 0,
    parseOk: parsed.ok,
    problems,
    summary,
  };
};
