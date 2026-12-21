import { randomUUID } from 'node:crypto';

import { and, asc, eq, gt, isNull, or, sql } from 'drizzle-orm';

import type { drizzle } from 'drizzle-orm/node-postgres';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';
import { promotionRequestId } from '@modules/ruleset/domain/helpers/promotion-request-id';

import { requestLintInTransaction } from './lint-job.adapter';
import { effectiveVersionSql, lockCatalogue } from './ruleset-catalogue-lock';
import * as schema from './schema';

import type {
  LegacyReadFailure,
  RelintProject,
  RulesetPromotion,
  RulesetVersion,
  RulesetVersionPort,
} from '@modules/ruleset/domain/ports/ruleset-version.port';

const {
  rulesetVersionsTable: versions,
  rulesetActiveVersionsTable: active,
  rulesetPromotionsTable: promotions,
  rulesetsTable: rulesets,
  projectsTable: projects,
  lintJobsTable: jobs,
} = schema;

const LEGACY_READ_LIMIT = { missing: 3, unavailable: 5 } as const;

type Database = ReturnType<typeof drizzle<typeof schema>>;

function toVersion(row: typeof versions.$inferSelect): RulesetVersion | null {
  if (
    !row.bundleBucket ||
    !row.bundleKey ||
    !row.bundleContentHash ||
    row.bundleBytes === null
  )
    return null;

  return {
    id: row.id,
    rulesetId: row.rulesetId,
    bundleHash: row.bundleHash,
    commitSha: row.commitSha,
    reference: {
      bucket: row.bundleBucket,
      key: row.bundleKey,
      versionId: row.bundleVersionId,
      contentHash: row.bundleContentHash,
      byteLength: row.bundleBytes,
    },
  };
}

export class RulesetVersionAdapter implements RulesetVersionPort {
  constructor(
    private readonly db: Database,
    private readonly engineId: string,
  ) {}

  async register(input: Omit<RulesetVersion, 'id'>) {
    const rows = await this.db
      .insert(versions)
      .values({
        rulesetId: input.rulesetId,
        bundleHash: input.bundleHash,
        bundleBucket: input.reference.bucket,
        bundleKey: input.reference.key,
        bundleVersionId: input.reference.versionId,
        bundleContentHash: input.reference.contentHash,
        bundleBytes: input.reference.byteLength,
        commitSha: input.commitSha,
      })
      .onConflictDoNothing()
      .returning();
    const row =
      rows[0] ??
      (
        await this.db
          .select()
          .from(versions)
          .where(
            and(
              eq(versions.rulesetId, input.rulesetId),
              eq(versions.bundleHash, input.bundleHash),
            ),
          )
      )[0];
    const version = toVersion(row);

    if (
      !version ||
      JSON.stringify(version.reference) !== JSON.stringify(input.reference)
    )
      throw new RulesetValidationError(
        'Existing ruleset version has different immutable bytes/reference',
      );

    return version;
  }

  async find(id: string) {
    const [row] = await this.db
      .select()
      .from(versions)
      .where(eq(versions.id, id));
    return row ? toVersion(row) : null;
  }

  async list(rulesetId: string) {
    return (
      await this.db
        .select()
        .from(versions)
        .where(eq(versions.rulesetId, rulesetId))
        .orderBy(asc(versions.createdAt), asc(versions.id))
    )
      .map(toVersion)
      .filter((version): version is RulesetVersion => version !== null);
  }

  async activeForRuleset(rulesetId: string) {
    const [row] = await this.db
      .select({ version: versions })
      .from(active)
      .innerJoin(versions, eq(versions.id, active.versionId))
      .where(eq(active.rulesetId, rulesetId));
    return row ? toVersion(row.version) : null;
  }

  async activateInitial(rulesetId: string, versionId: string): Promise<void> {
    await this.promoteVersion(rulesetId, versionId, false, true);
  }

  async activeForProject(projectId: string) {
    const [row] = await this.db
      .select({ id: effectiveVersionSql })
      .from(projects)
      .where(eq(projects.id, projectId));
    return row?.id ? this.find(String(row.id)) : null;
  }

  async promote(
    rulesetId: string,
    versionId: string,
    makeDefault = false,
  ): Promise<string> {
    const id = await this.promoteVersion(
      rulesetId,
      versionId,
      makeDefault,
      false,
    );

    if (id === null) throw new Error('Promotion did not return an event');

    return id;
  }

  async claimPromotion(leaseMs = 30000) {
    if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0)
      throw new RangeError('Invalid promotion lease');

    return this.db.transaction(async (tx) => {
      const [event] = await tx
        .select()
        .from(promotions)
        .where(
          and(
            isNull(promotions.completedAt),
            sql`${promotions.availableAt} <= clock_timestamp()`,
            or(
              isNull(promotions.leaseExpiresAt),
              sql`${promotions.leaseExpiresAt} <= clock_timestamp()`,
            ),
          ),
        )
        .orderBy(asc(promotions.createdAt), asc(promotions.id))
        .limit(1)
        .for('update', { skipLocked: true });

      if (!event) return null;

      const token = randomUUID();
      await tx
        .update(promotions)
        .set({
          leaseToken: token,
          leaseExpiresAt: sql`clock_timestamp() + ${leaseMs} * interval '1 millisecond'`,
        })
        .where(eq(promotions.id, event.id));
      return {
        id: event.id,
        rulesetId: event.rulesetId,
        versionId: event.versionId,
        includeImplicit: event.includeImplicit,
        cursor: event.cursor,
        targetProjectId: event.targetProjectId,
        leaseToken: token,
      };
    });
  }

  async renewPromotion(
    event: RulesetPromotion,
    leaseMs = 30000,
  ): Promise<boolean> {
    if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0)
      throw new RangeError('Invalid promotion lease');

    return this.db.transaction(async (tx) => {
      await tx
        .select({ id: promotions.id })
        .from(promotions)
        .where(eq(promotions.id, event.id))
        .for('update');
      const rows = await tx
        .update(promotions)
        .set({
          leaseExpiresAt: sql`clock_timestamp() + ${leaseMs} * interval '1 millisecond'`,
        })
        .where(
          and(
            eq(promotions.id, event.id),
            eq(promotions.leaseToken, event.leaseToken),
            isNull(promotions.completedAt),
            sql`${promotions.leaseExpiresAt} > clock_timestamp()`,
          ),
        )
        .returning({ id: promotions.id });
      return rows.length === 1;
    });
  }

  async projects(
    event: RulesetPromotion,
    limit: number,
  ): Promise<RelintProject[]> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new RangeError('Invalid promotion batch size');

    return this.db
      .select({
        id: projects.id,
        workspaceId: projects.workspaceId,
        specRevision: projects.specRevision,
      })
      .from(projects)
      .where(
        and(
          event.cursor ? gt(projects.id, event.cursor) : undefined,
          event.targetProjectId
            ? eq(projects.id, event.targetProjectId)
            : or(
                eq(projects.activeRulesetId, event.rulesetId),
                event.includeImplicit
                  ? isNull(projects.activeRulesetId)
                  : undefined,
              ),
        ),
      )
      .orderBy(asc(projects.id))
      .limit(limit);
  }

  async pendingLegacy(limit = 25): Promise<RelintProject[]> {
    return this.db.transaction(async (tx) => {
      const pending = await tx
        .select({
          id: projects.id,
          workspaceId: projects.workspaceId,
          specRevision: projects.specRevision,
          jobId: jobs.id,
        })
        .from(projects)
        .innerJoin(jobs, eq(jobs.projectId, projects.id))
        .innerJoin(
          schema.projectLintStateTable,
          eq(schema.projectLintStateTable.requestedJobId, jobs.id),
        )
        .where(
          and(
            eq(jobs.status, 'queued'),
            eq(jobs.engineId, 'spectral-legacy-v1'),
            eq(jobs.policyId, 'studio-v1'),
            eq(jobs.specRevision, projects.specRevision),
            sql`${effectiveVersionSql} = ${jobs.rulesetVersionId}`,
            sql`${jobs.availableAt} <= clock_timestamp()`,
          ),
        )
        .orderBy(asc(jobs.availableAt), asc(jobs.createdAt), asc(jobs.id))
        .limit(limit)
        .for('update', { of: jobs, skipLocked: true });

      // Retry delay only; no claim of a v2 lease/execution. Prevent poison legacy work
      // from starving later jobs, and rediscover after a dispatch-process crash.
      for (const row of pending)
        await tx
          .update(jobs)
          .set({ availableAt: sql`clock_timestamp() + interval '10 seconds'` })
          .where(eq(jobs.id, row.jobId));

      return pending.map(({ id, workspaceId, specRevision }) => ({
        id,
        workspaceId,
        specRevision,
      }));
    });
  }

  async enqueueBatch(
    event: RulesetPromotion,
    page: RelintProject[],
    deferred: string[] = [],
    readFailures: ReadonlyMap<string, LegacyReadFailure> = new Map(),
  ) {
    return this.db.transaction(async (tx) => {
      await lockCatalogue(tx);
      let retryTarget = false;
      let targetFailure: LegacyReadFailure | undefined;

      for (const item of [...page].sort((a, b) => a.id.localeCompare(b.id))) {
        const [project] = await tx
          .select()
          .from(projects)
          .where(eq(projects.id, item.id))
          .for('update');

        if (!project) continue;

        const [effective] = await tx
          .select({ id: effectiveVersionSql })
          .from(projects)
          .where(eq(projects.id, project.id));

        if (!effective.id) continue;
        // Selection changed to a catalogue entry not activated yet.
        // A concurrent save can supply the snapshot while the legacy read is in flight.
        const failure =
          project.specRevision === 0n
            ? readFailures.get(project.id)
            : undefined;
        if (failure || deferred.includes(project.id)) {
          if (event.targetProjectId) {
            retryTarget = true;
            targetFailure = failure;
          } else
            await tx
              .insert(promotions)
              .values({
                parentId: event.id,
                targetProjectId: project.id,
                rulesetId: event.rulesetId,
                versionId: event.versionId,
                includeImplicit: false,
                reason: 'retry',
                readFailures: failure ? 1 : 0,
                readFailure: failure,
                availableAt: sql`clock_timestamp() + interval '10 seconds'`,
              })
              .onConflictDoNothing();

          continue;
        }

        if (project.specRevision === 0n)
          throw new Error(
            'Promotion project needs an immutable snapshot before enqueue',
          );

        const requestId = promotionRequestId(event.id, project.id);
        const [existing] = await tx
          .select({ id: jobs.id })
          .from(jobs)
          .where(
            and(eq(jobs.projectId, project.id), eq(jobs.requestId, requestId)),
          );

        if (!existing)
          await requestLintInTransaction(tx, {
            projectId: project.id,
            requestId,
            specRevision: project.specRevision,
            rulesetVersionId: String(effective.id),
            engineId: this.engineId,
            policyId: 'studio-v1',
          });
      }

      // Lock event LAST, and check the lease after any project-lock wait. Roll back jobs on fencing failure.
      const [locked] = await tx
        .select()
        .from(promotions)
        .where(eq(promotions.id, event.id))
        .for('update');

      if (
        !locked ||
        locked.leaseToken !== event.leaseToken ||
        locked.cursor !== event.cursor ||
        locked.completedAt
      )
        throw new Error('Promotion lease lost');

      // Count only fenced read outcomes, never claims or interrupted attempts.
      const failures = targetFailure ? locked.readFailures + 1 : 0;
      const exhausted =
        targetFailure && failures >= LEGACY_READ_LIMIT[targetFailure];
      const updated = await tx
        .update(promotions)
        .set({
          readFailures: failures,
          readFailure: targetFailure ?? null,
          cursor: retryTarget
            ? event.cursor
            : (page.at(-1)?.id ?? event.cursor),
          completedAt:
            !exhausted && (retryTarget || page.length)
              ? null
              : sql`clock_timestamp()`,
          availableAt:
            retryTarget && !exhausted
              ? sql`clock_timestamp() + interval '10 seconds'`
              : sql`clock_timestamp()`,
          leaseToken: null,
          leaseExpiresAt: null,
        })
        .where(
          and(
            eq(promotions.id, event.id),
            eq(promotions.leaseToken, event.leaseToken),
            sql`${promotions.leaseExpiresAt} > clock_timestamp()`,
          ),
        )
        .returning();

      if (!updated.length) throw new Error('Promotion lease expired');

      return true;
    });
  }

  private async promoteVersion(
    rulesetId: string,
    versionId: string,
    makeDefault: boolean,
    initialOnly: boolean,
  ) {
    return this.db.transaction(async (tx) => {
      await lockCatalogue(tx, true);
      const [version] = await tx
        .select()
        .from(versions)
        .where(
          and(eq(versions.id, versionId), eq(versions.rulesetId, rulesetId)),
        );

      if (!version || !toVersion(version))
        throw new RulesetValidationError(
          'A verified stored version of this ruleset is required',
        );

      const [ruleset] = await tx
        .select()
        .from(rulesets)
        .where(eq(rulesets.id, rulesetId));
      const [activation] = await tx
        .select()
        .from(active)
        .where(eq(active.rulesetId, rulesetId));

      if (initialOnly && activation) return null;

      if (
        activation?.versionId === versionId &&
        (!makeDefault || ruleset.isPlatformDefault)
      ) {
        const [existing] = await tx
          .select({ id: promotions.id })
          .from(promotions)
          .where(
            and(
              eq(promotions.rulesetId, rulesetId),
              eq(promotions.versionId, versionId),
              eq(promotions.reason, 'promotion'),
            ),
          )
          .limit(1);

        if (existing) return existing.id;
      }

      if (makeDefault) {
        await tx
          .update(rulesets)
          .set({ isPlatformDefault: false })
          .where(eq(rulesets.isPlatformDefault, true));
        await tx
          .update(rulesets)
          .set({ isPlatformDefault: true })
          .where(eq(rulesets.id, rulesetId));
      }

      await tx
        .insert(active)
        .values({ rulesetId, versionId })
        .onConflictDoUpdate({ target: active.rulesetId, set: { versionId } });
      const [event] = await tx
        .insert(promotions)
        .values({
          rulesetId,
          versionId,
          includeImplicit: makeDefault || ruleset.isPlatformDefault,
        })
        .returning();
      return event.id;
    });
  }
}
