import { randomUUID } from 'node:crypto';

import { hasLintErrors } from '@apiora/oas-diagnostics';
import { and, asc, eq, lt, sql } from 'drizzle-orm';

import type { drizzle } from 'drizzle-orm/node-postgres';

import { effectiveVersionSql, lockCatalogue } from './ruleset-catalogue-lock';
import * as schema from './schema';

import type { ProjectLintDiagnosticModel } from '@modules/project/domain/models/project-lint-diagnostic.model';
import type {
  ClaimedLintJob,
  LintJobPort,
  LintRequest,
} from '@modules/project/domain/ports/lint-job.port';

const {
  lintJobsTable: jobs,
  projectLintStateTable: states,
  projectsTable: projects,
  rulesetVersionsTable: versions,
} = schema;
type Database = ReturnType<typeof drizzle<typeof schema>>;

// Reused by claim and recovery. No lock is acquired on the project by consumers.
const isCurrent = sql`EXISTS (
  SELECT 1 FROM ${states} JOIN ${projects} ON ${projects.id} = ${states.projectId}
  WHERE ${states.projectId} = ${jobs.projectId}
    AND ${states.requestedJobId} = ${jobs.id}
    AND ${states.requestedGeneration} = ${jobs.generation}
    AND ${projects.specRevision} = ${jobs.specRevision}
    AND (${effectiveVersionSql} IS NULL OR ${effectiveVersionSql} = ${jobs.rulesetVersionId})
)`;
const liveLease = (jobId: string, token: string) =>
  and(
    eq(jobs.id, jobId),
    eq(jobs.status, 'running'),
    eq(jobs.leaseToken, token),
    sql`${jobs.leaseExpiresAt} > clock_timestamp()`,
  );
const deadline = (leaseMs: number) =>
  sql`clock_timestamp() + ${leaseMs} * interval '1 millisecond'`;
const positiveInteger = (value: number) => {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new RangeError('Expected a positive safe integer');
};

/** No Nest dependency or global connection. The application owns the injected database/pool. */
export class LintJobAdapter implements LintJobPort {
  constructor(private readonly db: Database) {}

  async request(input: LintRequest) {
    return this.db.transaction((tx) => requestLintInTransaction(tx, input));
  }

  async claim(
    owner: string,
    engineId: string,
    leaseMs: number,
  ): Promise<ClaimedLintJob | null> {
    positiveInteger(leaseMs);
    if (!owner.trim()) throw new Error('Lease owner is required');
    return this.db.transaction(async (tx) => {
      const [candidate] = await tx
        .select()
        .from(jobs)
        .where(
          and(
            eq(jobs.status, 'queued'),
            eq(jobs.engineId, engineId),
            lt(jobs.attemptCount, jobs.maxAttempts),
            sql`${jobs.availableAt} <= clock_timestamp()`,
            isCurrent,
          ),
        )
        .orderBy(asc(jobs.availableAt), asc(jobs.createdAt), asc(jobs.id))
        .limit(1)
        .for('update', { skipLocked: true });
      if (!candidate) return null;
      const token = randomUUID();
      const [job] = await tx
        .update(jobs)
        .set({
          status: 'running',
          attemptCount: sql`${jobs.attemptCount} + 1`,
          leaseOwner: owner,
          leaseToken: token,
          leaseExpiresAt: deadline(leaseMs),
          startedAt: sql`clock_timestamp()`,
        })
        .where(eq(jobs.id, candidate.id))
        .returning();
      return {
        ...job,
        leaseToken: token,
        leaseExpiresAt: job.leaseExpiresAt as Date,
      };
    });
  }

  async renew(
    jobId: string,
    leaseToken: string,
    leaseMs: number,
  ): Promise<boolean> {
    positiveInteger(leaseMs);
    return this.db.transaction(async (tx) => {
      // Check expiry only after acquiring the lock, even if a lock wait outlasted the lease.
      await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(eq(jobs.id, jobId))
        .for('update');
      const rows = await tx
        .update(jobs)
        .set({ leaseExpiresAt: deadline(leaseMs) })
        .where(and(liveLease(jobId, leaseToken), isCurrent))
        .returning({ id: jobs.id });
      return rows.length === 1;
    });
  }

  async recoverExpired(limit = 100): Promise<number> {
    positiveInteger(limit);
    const result = await this.db.execute(sql`
      WITH expired AS (
        SELECT ${jobs.id} FROM ${jobs}
        WHERE ${jobs.status} = 'running' AND ${jobs.leaseExpiresAt} <= clock_timestamp()
        ORDER BY ${jobs.leaseExpiresAt}, ${jobs.id}
        LIMIT ${limit} FOR UPDATE SKIP LOCKED
      )
      UPDATE ${jobs} SET
        status = (CASE WHEN NOT ${isCurrent} THEN 'superseded'
          WHEN ${jobs.attemptCount} >= ${jobs.maxAttempts} THEN 'failed' ELSE 'queued' END)::lint_job_status,
        finished_at = CASE WHEN ${isCurrent} AND ${jobs.attemptCount} < ${jobs.maxAttempts}
          THEN NULL ELSE clock_timestamp() END,
        available_at = clock_timestamp(), lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
      WHERE ${jobs.id} IN (SELECT id FROM expired)
      RETURNING ${jobs.id}
    `);
    return result.rows.length;
  }

  async publish(
    jobId: string,
    leaseToken: string,
    diagnostics: ProjectLintDiagnosticModel[],
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await lockCatalogue(tx);
      const [identity] = await tx
        .select({ projectId: jobs.projectId })
        .from(jobs)
        .where(eq(jobs.id, jobId));
      if (!identity) return false;
      // All producers/publishers use project -> state -> job lock order.
      const [project] = await tx
        .select()
        .from(projects)
        .where(eq(projects.id, identity.projectId))
        .for('update');
      if (!project) return false;
      const [state] = await tx
        .select()
        .from(states)
        .where(eq(states.projectId, identity.projectId))
        .for('update');
      const [job] = await tx
        .select()
        .from(jobs)
        .where(eq(jobs.id, jobId))
        .for('update');
      if (!state || !job) return false;
      const [effective] = await tx
        .select({ id: effectiveVersionSql })
        .from(projects)
        .where(eq(projects.id, project.id));
      const current =
        (!effective.id || effective.id === job.rulesetVersionId) &&
        state.requestedJobId === job.id &&
        state.requestedGeneration === job.generation &&
        project.specRevision === job.specRevision;
      // Check expiry at the final SQL write, after any lock waits (not using the pod's clock).
      const finished = await tx
        .update(jobs)
        .set({
          status: current ? 'succeeded' : 'superseded',
          finishedAt: sql`clock_timestamp()`,
          leaseOwner: null,
          leaseToken: null,
          leaseExpiresAt: null,
        })
        .where(liveLease(jobId, leaseToken))
        .returning({ id: jobs.id });
      if (finished.length === 0 || !current) return false;
      const [version] = await tx
        .select({ rulesetId: versions.rulesetId })
        .from(versions)
        .where(eq(versions.id, job.rulesetVersionId));
      await tx
        .update(states)
        .set({
          diagnostics,
          hasErrors: hasLintErrors(diagnostics),
          lintedAt: sql`clock_timestamp()`,
          rulesetId: version.rulesetId,
          publishedGeneration: job.generation,
          publishedJobId: job.id,
          publishedSpecRevision: job.specRevision,
          publishedRulesetVersionId: job.rulesetVersionId,
          publishedEngineId: job.engineId,
          publishedPolicyId: job.policyId,
        })
        .where(eq(states.projectId, job.projectId));
      return true;
    });
  }
}

/** Reuses the producer transaction so revision, metadata and request commit together. */
export async function requestLintInTransaction(
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  input: LintRequest,
) {
  await lockCatalogue(tx);
  const maxAttempts = input.maxAttempts ?? 5;
  positiveInteger(maxAttempts);

  const [project] = await tx
    .select()
    .from(projects)
    .where(eq(projects.id, input.projectId))
    .for('update');
  if (!project) throw new Error('Lint project not found');
  const [existing] = await tx
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.projectId, input.projectId),
        eq(jobs.requestId, input.requestId),
      ),
    );
  if (existing) {
    if (
      existing.specRevision !== input.specRevision ||
      existing.rulesetVersionId !== input.rulesetVersionId ||
      existing.engineId !== input.engineId ||
      existing.policyId !== input.policyId ||
      existing.maxAttempts !== maxAttempts
    ) {
      throw new Error('Lint request identity conflict');
    }
    return existing;
  }
  const [effective] = await tx
    .select({ id: effectiveVersionSql })
    .from(projects)
    .where(eq(projects.id, project.id));
  if (effective.id && effective.id !== input.rulesetVersionId)
    throw new Error('Lint ruleset version is not current');
  if (project.specRevision !== input.specRevision)
    throw new Error('Lint revision is not current');
  await tx
    .insert(states)
    .values({ projectId: input.projectId, lintedAt: new Date(0) })
    .onConflictDoNothing();
  const [state] = await tx
    .select()
    .from(states)
    .where(eq(states.projectId, input.projectId))
    .for('update');
  const [job] = await tx
    .insert(jobs)
    .values({
      ...input,
      maxAttempts,
      generation: state.requestedGeneration + 1n,
    })
    .returning();
  await tx
    .update(states)
    .set({ requestedGeneration: job.generation, requestedJobId: job.id })
    .where(eq(states.projectId, input.projectId));
  // Running work may finish, but its publication will be fenced by the new request.
  await tx
    .update(jobs)
    .set({ status: 'superseded', finishedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(jobs.projectId, input.projectId),
        eq(jobs.status, 'queued'),
        sql`${jobs.id} <> ${job.id}`,
      ),
    );
  return job;
}
