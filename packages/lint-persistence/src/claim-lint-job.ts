import { randomUUID } from 'node:crypto';

import { and, asc, eq, lt, sql } from 'drizzle-orm';

import {
  compatible,
  deadline,
  isCurrent,
  jobs,
  liveLease,
  positiveInteger,
} from './lint-job-db';

import type { ClaimedLintJob, JobCompatibility } from './contracts';
import type { LintDatabase } from './lint-job-db';

export async function claimLintJob(
  db: LintDatabase,
  owner: string,
  engineId: string,
  leaseMs: number,
  options: JobCompatibility = {},
): Promise<ClaimedLintJob | null> {
  positiveInteger(leaseMs);

  if (!owner.trim()) throw new Error('Lease owner is required');

  return db.transaction(async (tx) => {
    const [candidate] = await tx
      .select()
      .from(jobs)
      .where(
        and(
          compatible(options),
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

    if (!job) throw new Error('Claim update returned no job');

    return {
      ...job,
      leaseToken: token,
      leaseExpiresAt: job.leaseExpiresAt as Date,
    };
  });
}

export async function renewLintLease(
  db: LintDatabase,
  jobId: string,
  leaseToken: string,
  leaseMs: number,
): Promise<boolean> {
  positiveInteger(leaseMs);
  return db.transaction(async (tx) => {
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

export async function recoverExpiredLintJobs(
  db: LintDatabase,
  limit = 100,
  options: JobCompatibility & { engineId?: string; backoffMs?: number } = {},
): Promise<number> {
  positiveInteger(limit);
  const result = await db.execute(sql`
    WITH expired AS (
      SELECT ${jobs.id} FROM ${jobs}
      WHERE ${compatible(options)} ${options.engineId ? sql`AND ${jobs.engineId} = ${options.engineId}` : sql``} AND ${jobs.status} = 'running' AND ${jobs.leaseExpiresAt} <= clock_timestamp()
      ORDER BY ${jobs.leaseExpiresAt}, ${jobs.id}
      LIMIT ${limit} FOR UPDATE SKIP LOCKED
    )
    UPDATE ${jobs} SET
      status = (CASE WHEN NOT ${isCurrent} THEN 'superseded'
        WHEN ${jobs.attemptCount} >= ${jobs.maxAttempts} THEN 'failed' ELSE 'queued' END)::lint_job_status,
      finished_at = CASE WHEN ${isCurrent} AND ${jobs.attemptCount} < ${jobs.maxAttempts}
        THEN NULL ELSE clock_timestamp() END,
      available_at = clock_timestamp() + ${options.backoffMs ?? 0} * interval '1 millisecond',
      result_quality = 'failed',
      last_error_code = 'lease-expired',
      lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
    WHERE ${jobs.id} IN (SELECT id FROM expired)
    RETURNING ${jobs.id}
  `);
  return result.rows.length;
}
