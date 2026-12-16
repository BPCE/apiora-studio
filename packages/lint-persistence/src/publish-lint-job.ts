import { hasLintErrors } from '@apiora/oas-diagnostics';
import { eq, sql } from 'drizzle-orm';

import type { OpenApiDiagnostic as ProjectLintDiagnosticModel } from '@apiora/oas-diagnostics';

import { effectiveVersionSql, lockCatalogue } from './catalogue-lock';
import { jobs, liveLease, projects, states, versions } from './lint-job-db';

import type { LintDatabase } from './lint-job-db';

export async function publishLintJob(
  db: LintDatabase,
  jobId: string,
  leaseToken: string,
  diagnostics: ProjectLintDiagnosticModel[],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockCatalogue(tx);
    const [identity] = await tx
      .select({ projectId: jobs.projectId })
      .from(jobs)
      .where(eq(jobs.id, jobId));

    if (!identity?.projectId) return false;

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

    if (
      !state ||
      !job ||
      job.publicationMode !== 'primary' ||
      job.projectId === null ||
      job.generation === null ||
      job.specRevision === null
    )
      return false;

    const [effective] = await tx
      .select({ id: effectiveVersionSql })
      .from(projects)
      .where(eq(projects.id, project.id));
    const current =
      (!effective?.id || effective?.id === job.rulesetVersionId) &&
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

    if (!version) throw new Error('Ruleset version disappeared');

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
