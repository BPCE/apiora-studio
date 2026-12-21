import { createHash } from 'node:crypto';

import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';

import type { ShadowAnalysis } from '@apiora/lint-persistence';
import type { drizzle } from 'drizzle-orm/node-postgres';

import { ProjectNotFoundError } from '@modules/project/domain/errors/project.error';
import {
  buildProjectMetadataPatch,
  readProjectSpecMetadata,
} from '@modules/project/domain/helpers/project-metadata-from-spec';
import {
  SpecRevisionConflictError,
  SpecRulesetVersionError,
  SpecSaveIdentityConflictError,
} from '@modules/project/domain/ports/spec-revision.port';
import { rethrowIfIdentityConflict } from '@modules/project/spi/adapters/project.adapter';
import { ProjectDomainMapper } from '@modules/project/spi/mappers/project-domain.mapper';

import { insertProject } from './insert-project';
import { requestLintInTransaction } from './lint-job.adapter';
import { effectiveVersionSql, lockCatalogue } from './ruleset-catalogue-lock';
import * as schema from './schema';

import type { PersistProjectModel } from '@modules/project/domain/models/persist-project.model';
import type { PersistProjectLintModel } from '@modules/project/domain/models/persist-project-lint.model';
import type {
  SaveSpecAck,
  SaveSpecInput,
  SpecRevisionPort,
} from '@modules/project/domain/ports/spec-revision.port';
import type { SpecSnapshotReference } from '@modules/project/domain/ports/spec-snapshot.port';
import type { PromotionLease } from '@modules/ruleset/domain/ports/ruleset-version.port';

const {
  projectsTable: projects,
  projectSpecRevisionsTable: revisions,
  lintJobsTable: jobs,
  projectLintStateTable: states,
  rulesetVersionsTable: versions,
  rulesetsTable: rulesets,
  rulesetPromotionsTable: promotions,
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
  constructor(
    private readonly db: Database,
    private readonly engineId: string,
  ) {}

  replay(input: SaveSpecInput): Promise<SaveSpecAck | null> {
    return replaySave(this.db, input);
  }

  async createWithSnapshot(
    project: PersistProjectModel,
    input: SaveSpecInput,
    reference: SpecSnapshotReference,
  ) {
    if (
      input.workspaceId !== project.workspaceId ||
      input.expectedRevision !== 0n
    )
      throw new Error('Invalid initial revision');
    const result = await this.persist(input, reference, project);
    return ProjectDomainMapper.toModel(result.project);
  }

  async save(
    input: SaveSpecInput,
    reference: SpecSnapshotReference,
  ): Promise<SaveSpecAck> {
    const result = await this.persist(input, reference);
    return result.ack;
  }

  private async persist(
    input: SaveSpecInput,
    reference: SpecSnapshotReference,
    initial?: PersistProjectModel,
  ) {
    if (
      reference.contentHash !== contentHash(input.content) ||
      reference.byteLength !== Buffer.byteLength(input.content)
    )
      throw new Error('Snapshot does not match save content');

    const metadata = input.metadata ?? readProjectSpecMetadata(input.content);

    return this.db
      .transaction(async (tx) => {
        await lockCatalogue(tx);
        const [project] = initial
          ? [await insertProject(tx, initial, input.projectId)]
          : await tx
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

        if (replay) return { ack: replay, project };

        if (project.specRevision !== input.expectedRevision)
          throw new SpecRevisionConflictError(
            'The specification has changed; reload or resolve the conflict explicitly',
          );

        const [effective] = await tx
          .select({ id: effectiveVersionSql })
          .from(projects)
          .where(eq(projects.id, project.id));
        const versionId = effective.id
          ? String(effective.id)
          : input.rulesetVersionId;

        if (!versionId)
          throw new SpecRulesetVersionError(
            'Promote an immutable ruleset version before enabling S3 saves',
          );

        const [version] = await tx
          .select({ rulesetId: versions.rulesetId })
          .from(versions)
          .where(eq(versions.id, versionId));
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
        const patch = {
          ...(metadata ? buildProjectMetadataPatch(project, metadata) : {}),
          specRevision: revision,
          updatedAt: new Date(),
        };
        await tx.update(projects).set(patch).where(eq(projects.id, project.id));
        const job = await requestLintInTransaction(tx, {
          projectId: project.id,
          requestId: input.saveRequestId,
          specRevision: revision,
          rulesetVersionId: versionId,
          engineId: this.engineId,
          policyId: STUDIO_LINT_POLICY_ID,
        });
        return {
          project: { ...project, ...patch },
          ack: { revision, generation: job.generation, jobId: job.id },
        };
      })
      .catch(rethrowIfIdentityConflict);
  }

  async beginLegacyFile(
    projectId: string,
    rulesetVersionId: string,
  ): Promise<bigint | null> {
    return this.db.transaction(async (tx) => {
      await lockCatalogue(tx);
      const [project] = await tx
        .select()
        .from(projects)
        .where(eq(projects.id, projectId))
        .for('update');

      if (!project || project.specRevision !== 0n) return null;

      const [effective] = await tx
        .select({ id: effectiveVersionSql })
        .from(projects)
        .where(eq(projects.id, projectId));

      if (effective.id !== rulesetVersionId) return null;

      await tx
        .insert(states)
        .values({ projectId, lintedAt: new Date(0) })
        .onConflictDoNothing();
      const [state] = await tx
        .update(states)
        .set({
          requestedGeneration: sql`${states.requestedGeneration} + 1`,
          requestedJobId: null,
        })
        .where(eq(states.projectId, projectId))
        .returning();
      return state.requestedGeneration;
    });
  }

  async publishLegacy(
    state: PersistProjectLintModel,
    revision: bigint,
    generation: bigint,
    rulesetVersionId?: string,
    promotionLease?: PromotionLease,
    analysis?: ShadowAnalysis & { snapshotHash: string; bundleHash: string },
  ) {
    return this.db.transaction(async (tx) => {
      await lockCatalogue(tx);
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
        (current.publishedRulesetVersionId !== null && !rulesetVersionId) ||
        (current.publishedEngineId !== null &&
          current.publishedEngineId !== LEGACY_LINT_ENGINE_ID) ||
        (revision !== 0n && !current.requestedJobId)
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
            eq(jobs.publicationMode, 'primary'),
            or(
              ne(jobs.engineId, LEGACY_LINT_ENGINE_ID),
              ne(jobs.policyId, STUDIO_LINT_POLICY_ID),
            ),
          ),
        )
        .limit(1);

      if (v2Request) return false;

      if (revision === 0n) {
        if (analysis?.quality === 'degraded') return false;

        const [effective] = await tx
          .select({ id: effectiveVersionSql })
          .from(projects)
          .where(eq(projects.id, project.id));

        if (
          !rulesetVersionId ||
          current.requestedJobId ||
          effective.id !== rulesetVersionId
        )
          return false;

        if (promotionLease) {
          await tx
            .select({ id: promotions.id })
            .from(promotions)
            .where(eq(promotions.id, promotionLease.id))
            .for('update');
          const finished = await tx
            .update(promotions)
            .set({
              cursor: project.id,
              completedAt: sql`clock_timestamp()`,
              leaseToken: null,
              leaseExpiresAt: null,
            })
            .where(
              and(
                eq(promotions.id, promotionLease.id),
                eq(promotions.targetProjectId, project.id),
                eq(promotions.leaseToken, promotionLease.leaseToken),
                isNull(promotions.completedAt),
                sql`${promotions.leaseExpiresAt} > clock_timestamp()`,
              ),
            )
            .returning({ id: promotions.id });

          if (!finished.length) return false;
        }

        await tx
          .update(states)
          .set({
            ...state,
            publishedGeneration: generation,
            publishedJobId: null,
            publishedSpecRevision: 0n,
            publishedRulesetVersionId: rulesetVersionId,
            publishedEngineId: LEGACY_LINT_ENGINE_ID,
            publishedPolicyId: STUDIO_LINT_POLICY_ID,
          })
          .where(eq(states.projectId, project.id));
        return true;
      }

      if (!current.requestedJobId) return false;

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

      const [effective] = await tx
        .select({ id: effectiveVersionSql })
        .from(projects)
        .where(eq(projects.id, project.id));

      if (
        (effective.id && effective.id !== rulesetVersionId) ||
        (rulesetVersionId && rulesetVersionId !== job.rulesetVersionId)
      )
        return false;

      if (analysis) {
        const [revisionRow] = await tx
          .select()
          .from(revisions)
          .where(
            and(
              eq(revisions.projectId, job.projectId),
              eq(revisions.revision, job.specRevision),
            ),
          );
        const [versionRow] = await tx
          .select()
          .from(versions)
          .where(eq(versions.id, job.rulesetVersionId));

        if (
          !rulesetVersionId ||
          revisionRow?.contentHash !== analysis.snapshotHash ||
          versionRow?.bundleHash !== analysis.bundleHash
        )
          return false;
      }

      // Only a pinned bundle actually executed by the legacy worker can succeed.
      // A mutable legacy run closes the unexecuted durable request as superseded.
      await tx
        .update(jobs)
        .set({
          status: rulesetVersionId
            ? analysis?.quality === 'degraded'
              ? 'degraded'
              : 'succeeded'
            : 'superseded',
          resultQuality: analysis?.quality ?? null,
          resultDiagnostics: analysis?.studio ?? null,
          resultRawDiagnostics: analysis?.raw ?? null,
          finishedAt: sql`clock_timestamp()`,
        })
        .where(eq(jobs.id, job.id));

      // Keep the attempt for investigation, without replacing the last complete publication.
      if (analysis?.quality === 'degraded') return false;

      await tx
        .update(states)
        .set({
          ...state,
          publishedGeneration: generation,
          publishedJobId: job.id,
          publishedSpecRevision: revision,
          publishedEngineId: LEGACY_LINT_ENGINE_ID,
          publishedPolicyId: job.policyId,
          publishedRulesetVersionId: rulesetVersionId ?? null,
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

  if (existing.generation === null)
    throw new Error('Save job is not a project request');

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
