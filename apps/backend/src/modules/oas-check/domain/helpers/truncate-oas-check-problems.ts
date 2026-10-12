import { OAS_CHECK_PROBLEMS_RETURN_MAX } from '@apiora/contracts';

import type { OasCheckProblemModel } from '../models/oas-check-result.model';

const SEVERITIES = ['error', 'warn', 'info'] as const;

/**
 * Keeps a balanced sample across severities so filters still have rows,
 * while `summary` can stay complete from the full run.
 */
export const truncateOasCheckProblems = (
  problems: OasCheckProblemModel[],
  max = OAS_CHECK_PROBLEMS_RETURN_MAX,
): { problems: OasCheckProblemModel[]; truncated: boolean } => {
  if (problems.length <= max) {
    return { problems, truncated: false };
  }

  const buckets: Record<(typeof SEVERITIES)[number], OasCheckProblemModel[]> = {
    error: [],
    warn: [],
    info: [],
  };
  for (const problem of problems) {
    buckets[problem.severity].push(problem);
  }

  const baseQuota = Math.max(1, Math.floor(max / SEVERITIES.length));
  const picked: OasCheckProblemModel[] = [];
  for (const severity of SEVERITIES) {
    picked.push(...buckets[severity].slice(0, baseQuota));
  }

  let remaining = max - picked.length;
  for (const severity of SEVERITIES) {
    if (remaining <= 0) {
      break;
    }
    const already = Math.min(baseQuota, buckets[severity].length);
    const extra = buckets[severity].slice(already, already + remaining);
    picked.push(...extra);
    remaining -= extra.length;
  }

  return { problems: picked, truncated: true };
};
