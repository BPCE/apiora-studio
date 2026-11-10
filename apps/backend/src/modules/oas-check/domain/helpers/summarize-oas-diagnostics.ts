import { OAS_CHECK_PROBLEMS_RETURN_MAX } from '@apiora/contracts';
import { isApioraCustomLintCode } from '@apiora/oas-diagnostics';

import type { OpenApiDiagnostic } from '@apiora/oas-diagnostics';

import { truncateOasCheckProblems } from './truncate-oas-check-problems';

import type { OasCheckProblemModel } from '../models/oas-check-result.model';

export function summarizeOasDiagnostics(
  diagnostics: OpenApiDiagnostic[],
  rulesetId: string | null,
) {
  const summary = { error: 0, warn: 0, info: 0 };
  const buckets: Record<'error' | 'warn' | 'info', OasCheckProblemModel[]> = {
    error: [],
    warn: [],
    info: [],
  };
  const sampleCap = OAS_CHECK_PROBLEMS_RETURN_MAX;

  for (const item of diagnostics) {
    if (isApioraCustomLintCode(item.code)) {
      continue;
    }

    if (
      item.severity !== 'error' &&
      item.severity !== 'warn' &&
      item.severity !== 'info'
    ) {
      continue;
    }

    summary[item.severity] += 1;

    if (buckets[item.severity].length < sampleCap) {
      buckets[item.severity].push({
        severity: item.severity,
        code: item.code,
        message: item.message,
        path: item.path || undefined,
        line: item.line,
        column: item.column,
      });
    }
  }

  const totalProblems = summary.error + summary.warn + summary.info;
  const { problems } = truncateOasCheckProblems(
    [...buckets.error, ...buckets.warn, ...buckets.info],
    sampleCap,
  );

  return {
    ok: summary.error === 0,
    summary,
    problems,
    problemsTruncated: totalProblems > problems.length,
    rulesetId,
  };
}
