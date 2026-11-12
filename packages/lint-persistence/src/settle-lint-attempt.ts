import { hasLintErrors } from '@apiora/oas-diagnostics';
import { and, eq, sql } from 'drizzle-orm';

import { lockCatalogue } from './catalogue-lock';
import {
  deadline,
  isCurrent,
  jobs,
  liveLease,
  projects,
  states,
  versions,
} from './lint-job-db';

import type { ClaimedLintJob, ShadowAnalysis } from './contracts';
import type { LintDatabase } from './lint-job-db';

export async function settleLintAttempt(
  db: LintDatabase,
  job: ClaimedLintJob,
  analysis?: ShadowAnalysis,
  failure?: { code: string; retryMs: number | null },
) {
  return db.transaction(async (tx) => {
    await lockCatalogue(tx);

    if (job.projectId !== null) {
      await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, job.projectId))
        .for('update');
      await tx
        .select({ id: states.projectId })
        .from(states)
        .where(eq(states.projectId, job.projectId))
        .for('update');
    }

    await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(eq(jobs.id, job.id))
      .for('update');
    const [current] = await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.id, job.id), isCurrent));
    const retry =
      !analysis &&
      failure?.retryMs !== null &&
      job.attemptCount < job.maxAttempts;
    const status = !current
      ? 'superseded'
      : analysis
        ? analysis.quality === 'complete'
          ? 'succeeded'
          : 'degraded'
        : retry
          ? 'queued'
          : 'failed';
    const rows = await tx
      .update(jobs)
      .set({
        status,
        resultQuality: analysis?.quality ?? 'failed',
        resultDiagnostics: analysis?.studio ?? null,
        resultRawDiagnostics: analysis?.raw ?? null,
        lastErrorCode:
          failure?.code ??
          (analysis?.quality === 'degraded' ? 'spectral-runtime' : null),
        lastErrorSummary: failure?.code ?? null,
        availableAt: retry
          ? deadline(failure!.retryMs!)
          : sql`${jobs.availableAt}`,
        finishedAt: status === 'queued' ? null : sql`clock_timestamp()`,
        leaseOwner: null,
        leaseToken: null,
        leaseExpiresAt: null,
      })
      .where(
        and(
          liveLease(job.id, job.leaseToken),
          eq(jobs.publicationMode, job.publicationMode),
          eq(jobs.engineId, job.engineId),
          eq(jobs.protocolVersion, job.protocolVersion),
          eq(jobs.policyId, job.policyId),
        ),
      )
      .returning({ id: jobs.id });
    const settled = rows.length === 1 && !!current;

    if (
      settled &&
      job.projectId !== null &&
      job.generation !== null &&
      job.specRevision !== null &&
      job.publicationMode === 'primary' &&
      analysis?.quality === 'complete'
    ) {
      const [version] = await tx
        .select({ rulesetId: versions.rulesetId })
        .from(versions)
        .where(eq(versions.id, job.rulesetVersionId));

      if (!version) throw new Error('Ruleset version disappeared');

      await tx
        .update(states)
        .set({
          diagnostics: analysis.studio,
          hasErrors: hasLintErrors(analysis.studio),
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
    }

    return settled;
  });
}

export async function finishShadowLint(
  db: LintDatabase,
  job: ClaimedLintJob,
  analysis: ShadowAnalysis,
) {
  if (
    job.publicationMode !== 'shadow' ||
    !['complete', 'degraded'].includes(analysis.quality)
  )
    throw new Error('Invalid shadow quality');

  return settleLintAttempt(db, job, analysis);
}

export async function failShadowLint(
  db: LintDatabase,
  job: ClaimedLintJob,
  code: string,
  retryMs: number | null,
) {
  if (
    job.publicationMode !== 'shadow' ||
    (retryMs !== null && (!Number.isSafeInteger(retryMs) || retryMs < 0))
  )
    throw new RangeError('Invalid shadow retry');

  return settleLintAttempt(db, job, undefined, { code, retryMs });
}

export async function finishPrimaryLint(
  db: LintDatabase,
  job: ClaimedLintJob,
  analysis: ShadowAnalysis,
) {
  if (
    job.publicationMode !== 'primary' ||
    !['complete', 'degraded'].includes(analysis.quality)
  )
    throw new Error('Invalid primary result');

  return settleLintAttempt(db, job, analysis);
}

export async function failPrimaryLint(
  db: LintDatabase,
  job: ClaimedLintJob,
  code: string,
  retryMs: number | null,
) {
  if (
    job.publicationMode !== 'primary' ||
    (retryMs !== null && (!Number.isSafeInteger(retryMs) || retryMs < 0))
  )
    throw new Error('Invalid primary failure');

  return settleLintAttempt(db, job, undefined, { code, retryMs });
}
