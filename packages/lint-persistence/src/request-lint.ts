import { and, eq, sql } from 'drizzle-orm';

import { effectiveVersionSql, lockCatalogue } from './catalogue-lock';
import { LINT_PROTOCOL_VERSION } from './contracts';
import {
  jobs,
  positiveInteger,
  projectJob,
  projects,
  states,
} from './lint-job-db';

import type { LintRequest } from './contracts';
import type { LintTransaction } from './lint-job-db';

/** Reuses the producer transaction so revision, metadata and request commit together. */
export async function requestLintInTransaction(
  tx: LintTransaction,
  input: LintRequest,
) {
  await lockCatalogue(tx);
  const maxAttempts = input.maxAttempts ?? 5;
  const protocolVersion = input.protocolVersion ?? LINT_PROTOCOL_VERSION;
  positiveInteger(protocolVersion);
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
      existing.protocolVersion !== protocolVersion ||
      existing.publicationMode !== 'primary' ||
      existing.maxAttempts !== maxAttempts
    ) {
      throw new Error('Lint request identity conflict');
    }

    return projectJob(existing);
  }

  const [effective] = await tx
    .select({ id: effectiveVersionSql })
    .from(projects)
    .where(eq(projects.id, project.id));

  if (effective?.id && effective?.id !== input.rulesetVersionId)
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

  if (!state) throw new Error('Lint state disappeared');

  const [job] = await tx
    .insert(jobs)
    .values({
      ...input,
      maxAttempts,
      protocolVersion,
      publicationMode: 'primary',
      generation: state.requestedGeneration + 1n,
    })
    .returning();

  if (!job) throw new Error('Lint request insert returned no job');

  const inserted = projectJob(job);
  await tx
    .update(states)
    .set({
      requestedGeneration: inserted.generation,
      requestedJobId: inserted.id,
    })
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
  return projectJob(job);
}
