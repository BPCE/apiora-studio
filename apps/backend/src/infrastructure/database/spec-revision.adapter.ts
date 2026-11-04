import { createHash } from 'node:crypto';

import { and, eq, ne, or, sql } from 'drizzle-orm';

import type { drizzle } from 'drizzle-orm/node-postgres';

import { ProjectNotFoundError } from '@modules/project/domain/errors/project.error';
import { buildProjectMetadataPatchFromSpec } from '@modules/project/domain/helpers/project-metadata-from-spec';
import {
  SpecRevisionConflictError,
  SpecRulesetVersionError,
  SpecSaveIdentityConflictError,
} from '@modules/project/domain/ports/spec-revision.port';
import { rethrowIfIdentityConflict } from '@modules/project/spi/adapters/project.adapter';

import { requestLintInTransaction } from './lint-job.adapter';
import * as schema from './schema';

import type { PersistProjectLintModel } from '@modules/project/domain/models/persist-project-lint.model';
import type {
  SaveSpecAck,
  SaveSpecInput,
  SpecRevisionPort,
} from '@modules/project/domain/ports/spec-revision.port';
import type { SpecSnapshotReference } from '@modules/project/domain/ports/spec-snapshot.port';

const {
  projectsTable: projects,
  projectSpecRevisionsTable: revisions,
  lintJobsTable: jobs,
  projectLintStateTable: states,
  rulesetVersionsTable: versions,
  rulesetsTable: rulesets,
} = schema;
type Database = ReturnType<typeof drizzle<typeof schema>>;
const contentHash = (content: string) =>
  createHash('sha256').update(content).digest('hex');
const requestHash = (input: SaveSpecInput) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        input.expectedRevision.toString(),
        contentHash(input.content),
      ]),
    )
    .digest('hex');
export const LEGACY_LINT_ENGINE_ID = 'spectral-legacy-v1';
export const STUDIO_LINT_POLICY_ID = 'studio-v1';

export class SpecRevisionAdapter implements SpecRevisionPort {
  constructor(private readonly db: Database) {}

  replay(input: SaveSpecInput): Promise<SaveSpecAck | null> {
    return replaySave(this.db, input);
  }

  async save(
    input: SaveSpecInput,
    reference: SpecSnapshotReference,
  ): Promise<SaveSpecAck> {
    if (
      reference.contentHash !== contentHash(input.content) ||
      reference.byteLength !== Buffer.byteLength(input.content)
    )
      throw new Error('Snapshot does not match save content');
    return this.db
      .transaction(async (tx) => {
        const [project] = await tx
          .select()
          .from(projects)
          .where(
            and(
              eq(projects.id, input.projectId),
              eq(projects.workspaceId, input.workspaceId),
            ),
          )
          .for('update');
        if (!project) throw new ProjectNotFoundError(input.projectId);
        const replay = await replaySave(tx, input);
        if (replay) return replay;
        if (project.specRevision !== input.expectedRevision)
          throw new SpecRevisionConflictError(
            'The specification has changed; reload or resolve the conflict explicitly',
          );
        const [version] = await tx
          .select({ rulesetId: versions.rulesetId })
          .from(versions)
          .where(eq(versions.id, input.rulesetVersionId));
        const [defaultRuleset] = project.activeRulesetId
          ? []
          : await tx
              .select({ id: rulesets.id })
              .from(rulesets)
              .where(eq(rulesets.isPlatformDefault, true));
        if (
          !version ||
          version.rulesetId !== (project.activeRulesetId ?? defaultRuleset?.id)
        )
          throw new SpecRulesetVersionError(
            'Register and configure an immutable version of the selected ruleset before enabling S3 saves',
          );
        const revision = project.specRevision + 1n;
        await tx.insert(revisions).values({
          projectId: project.id,
          revision,
          contentHash: reference.contentHash,
          snapshotBucket: reference.bucket,
          snapshotKey: reference.key,
          snapshotVersionId: reference.versionId,
          snapshotBytes: reference.byteLength,
          saveRequestId: input.saveRequestId,
          requestHash: requestHash(input),
          expectedRevision: input.expectedRevision,
        });
        await tx
          .update(projects)
          .set({
            ...buildProjectMetadataPatchFromSpec(project, input.content),
            specRevision: revision,
            updatedAt: new Date(),
          })
          .where(eq(projects.id, project.id));
        const job = await requestLintInTransaction(tx, {
          projectId: project.id,
          requestId: input.saveRequestId,
          specRevision: revision,
          rulesetVersionId: input.rulesetVersionId,
          engineId: LEGACY_LINT_ENGINE_ID,
          policyId: STUDIO_LINT_POLICY_ID,
        });
        return { revision, generation: job.generation, jobId: job.id };
      })
      .catch(rethrowIfIdentityConflict);
  }

  async publishLegacy(
    state: PersistProjectLintModel,
    revision: bigint,
    generation: bigint,
  ) {
    return this.db.transaction(async (tx) => {
      const [project] = await tx
        .select()
        .from(projects)
        .where(eq(projects.id, state.projectId))
        .for('update');
      if (!project || project.specRevision !== revision) return false;
      const [current] = await tx
        .select()
        .from(states)
        .where(eq(states.projectId, state.projectId))
        .for('update');
      if (
        !current ||
        current.requestedGeneration !== generation ||
        current.publishedGeneration >= generation ||
        current.publishedRulesetVersionId !== null ||
        (current.publishedEngineId !== null &&
          current.publishedEngineId !== LEGACY_LINT_ENGINE_ID) ||
        !current.requestedJobId
      )
        return false;
      // Keep the cutover fenced even if a stale producer queues a legacy request
      // before the first v2 result has been published.
      const [v2Request] = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(
          and(
            eq(jobs.projectId, state.projectId),
            or(
              ne(jobs.engineId, LEGACY_LINT_ENGINE_ID),
              ne(jobs.policyId, STUDIO_LINT_POLICY_ID),
            ),
          ),
        )
        .limit(1);
      if (v2Request) return false;
      const [job] = await tx
        .select()
        .from(jobs)
        .where(eq(jobs.id, current.requestedJobId))
        .for('update');
      if (
        !job ||
        job.projectId !== state.projectId ||
        job.specRevision !== revision ||
        job.generation !== generation ||
        job.engineId !== LEGACY_LINT_ENGINE_ID ||
        job.policyId !== STUDIO_LINT_POLICY_ID ||
        job.status !== 'queued'
      )
        return false;
      // The mutable legacy ruleset was used, NOT this job's immutable bundle.
      // Close the unexecuted request without reporting a successful v2 execution.
      await tx
        .update(jobs)
        .set({ status: 'superseded', finishedAt: sql`clock_timestamp()` })
        .where(eq(jobs.id, job.id));
      await tx
        .update(states)
        .set({
          ...state,
          publishedGeneration: generation,
          publishedJobId: job.id,
          publishedSpecRevision: revision,
          publishedEngineId: LEGACY_LINT_ENGINE_ID,
          publishedPolicyId: job.policyId,
          publishedRulesetVersionId: null,
        })
        .where(eq(states.projectId, state.projectId));
      return true;
    });
  }

  async current(workspaceId: string, projectId: string) {
    const [row] = await this.db
      .select({
        revision: revisions.revision,
        bucket: revisions.snapshotBucket,
        key: revisions.snapshotKey,
        versionId: revisions.snapshotVersionId,
        contentHash: revisions.contentHash,
        byteLength: revisions.snapshotBytes,
        generation: states.requestedGeneration,
      })
      .from(projects)
      .innerJoin(
        revisions,
        and(
          eq(revisions.projectId, projects.id),
          eq(revisions.revision, projects.specRevision),
        ),
      )
      .leftJoin(states, eq(states.projectId, projects.id))
      .where(
        and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)),
      );
    if (
      !row ||
      row.bucket === null ||
      row.key === null ||
      row.byteLength === null
    )
      return null;
    return {
      revision: row.revision,
      generation: row.generation ?? 0n,
      reference: {
        bucket: row.bucket,
        key: row.key,
        versionId: row.versionId,
        contentHash: row.contentHash,
        byteLength: row.byteLength,
      },
    };
  }
}

async function replaySave(
  db: Pick<Database, 'select'>,
  input: SaveSpecInput,
): Promise<SaveSpecAck | null> {
  const [existing] = await db
    .select({
      revision: revisions.revision,
      requestHash: revisions.requestHash,
      generation: jobs.generation,
      jobId: jobs.id,
    })
    .from(revisions)
    .innerJoin(projects, eq(projects.id, revisions.projectId))
    .innerJoin(
      jobs,
      and(
        eq(jobs.projectId, revisions.projectId),
        eq(jobs.requestId, revisions.saveRequestId),
      ),
    )
    .where(
      and(
        eq(projects.workspaceId, input.workspaceId),
        eq(projects.id, input.projectId),
        eq(revisions.saveRequestId, input.saveRequestId),
      ),
    );
  if (!existing) return null;
  if (existing.requestHash !== requestHash(input))
    throw new SpecSaveIdentityConflictError(
      'Save identity reused with different content or precondition',
    );
  return {
    revision: existing.revision,
    generation: existing.generation,
    jobId: existing.jobId,
  };
}
