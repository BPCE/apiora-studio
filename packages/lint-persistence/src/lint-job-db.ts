import { and, eq, sql } from 'drizzle-orm';

import type { drizzle } from 'drizzle-orm/node-postgres';

import { effectiveVersionSql } from './catalogue-lock';
import { LINT_PROTOCOL_VERSION } from './contracts';
import * as schema from './schema';

import type { JobCompatibility, LintJobModel } from './contracts';

export type LintDatabase = ReturnType<typeof drizzle<typeof schema>>;

export type LintTransaction = Parameters<
  Parameters<LintDatabase['transaction']>[0]
>[0];

export const {
  lintJobsTable: jobs,
  projectLintStateTable: states,
  projectsTable: projects,
  rulesetVersionsTable: versions,
} = schema;

export function projectJob(row: typeof jobs.$inferSelect): LintJobModel {
  if (
    row.projectId === null ||
    row.specRevision === null ||
    row.generation === null
  )
    throw new Error('Expected project job');

  return {
    ...row,
    projectId: row.projectId,
    specRevision: row.specRevision,
    generation: row.generation,
  };
}

// Reused by claim and recovery. No lock is acquired on the project by consumers.
export const isCurrent = sql`((${jobs.projectId} IS NULL AND ${jobs.expiresAt} > clock_timestamp()) OR EXISTS (
  SELECT 1 FROM ${states} JOIN ${projects} ON ${projects.id} = ${states.projectId}
  WHERE ${states.projectId} = ${jobs.projectId}
    AND ${states.requestedJobId} = CASE WHEN ${jobs.publicationMode} = 'shadow' THEN ${jobs.shadowOfJobId} ELSE ${jobs.id} END
    AND ${states.requestedGeneration} = ${jobs.generation}
    AND ${projects.specRevision} = ${jobs.specRevision}
    AND (${effectiveVersionSql} IS NULL OR ${effectiveVersionSql} = ${jobs.rulesetVersionId})
))`;

export const liveLease = (jobId: string, token: string) =>
  and(
    eq(jobs.id, jobId),
    eq(jobs.status, 'running'),
    eq(jobs.leaseToken, token),
    sql`${jobs.leaseExpiresAt} > clock_timestamp()`,
  );

export const deadline = (leaseMs: number) =>
  sql`clock_timestamp() + ${leaseMs} * interval '1 millisecond'`;

export const positiveInteger = (value: number) => {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new RangeError('Expected a positive safe integer');
};

export const compatible = (options: JobCompatibility = {}) =>
  and(
    eq(jobs.publicationMode, options.publicationMode ?? 'primary'),
    eq(jobs.protocolVersion, options.protocolVersion ?? LINT_PROTOCOL_VERSION),
    options.policyId ? eq(jobs.policyId, options.policyId) : undefined,
  );
