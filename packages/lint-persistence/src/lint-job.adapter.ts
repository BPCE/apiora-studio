import { randomUUID } from "node:crypto";

import { alias } from "drizzle-orm/pg-core";
import {
  hasLintErrors,
  compareLintAnalyses,
  type LintAnalysisEvidence,
} from "@apiora/oas-diagnostics";
import { and, asc, eq, lt, sql, isNotNull, inArray } from "drizzle-orm";

import type { drizzle } from "drizzle-orm/node-postgres";

import { effectiveVersionSql, lockCatalogue } from "./catalogue-lock";
import * as schema from "./schema";

import type { OpenApiDiagnostic as ProjectLintDiagnosticModel } from "@apiora/oas-diagnostics";
import {
  LINT_PROTOCOL_VERSION,
  STUDIO_POLICY_ID,
  SHADOW_ENGINE_ID_PATTERN,
} from "./contracts";
import type {
  ClaimedLintJob,
  LintJobPort,
  LintJobModel,
  LintRequest,
  JobCompatibility,
  ShadowAnalysis,
} from "./contracts";
const {
  lintJobsTable: jobs,
  projectLintStateTable: states,
  projectsTable: projects,
  rulesetVersionsTable: versions,
} = schema;

type Database = ReturnType<typeof drizzle<typeof schema>>;

function projectJob(row: typeof jobs.$inferSelect): LintJobModel {
  if (
    row.projectId === null ||
    row.specRevision === null ||
    row.generation === null
  )
    throw new Error("Expected project job");

  return {
    ...row,
    projectId: row.projectId,
    specRevision: row.specRevision,
    generation: row.generation,
  };
}

// Reused by claim and recovery. No lock is acquired on the project by consumers.
const isCurrent = sql`((${jobs.projectId} IS NULL AND ${jobs.expiresAt} > clock_timestamp()) OR EXISTS (
  SELECT 1 FROM ${states} JOIN ${projects} ON ${projects.id} = ${states.projectId}
  WHERE ${states.projectId} = ${jobs.projectId}
    AND ${states.requestedJobId} = CASE WHEN ${jobs.publicationMode} = 'shadow' THEN ${jobs.shadowOfJobId} ELSE ${jobs.id} END
    AND ${states.requestedGeneration} = ${jobs.generation}
    AND ${projects.specRevision} = ${jobs.specRevision}
    AND (${effectiveVersionSql} IS NULL OR ${effectiveVersionSql} = ${jobs.rulesetVersionId})
))`;
const liveLease = (jobId: string, token: string) =>
  and(
    eq(jobs.id, jobId),
    eq(jobs.status, "running"),
    eq(jobs.leaseToken, token),
    sql`${jobs.leaseExpiresAt} > clock_timestamp()`,
  );
const deadline = (leaseMs: number) =>
  sql`clock_timestamp() + ${leaseMs} * interval '1 millisecond'`;
const positiveInteger = (value: number) => {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new RangeError("Expected a positive safe integer");
};

const compatible = (options: JobCompatibility = {}) =>
  and(
    eq(jobs.publicationMode, options.publicationMode ?? "primary"),
    eq(jobs.protocolVersion, options.protocolVersion ?? LINT_PROTOCOL_VERSION),
    options.policyId ? eq(jobs.policyId, options.policyId) : undefined,
  );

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
    options: JobCompatibility = {},
  ): Promise<ClaimedLintJob | null> {
    positiveInteger(leaseMs);

    if (!owner.trim()) throw new Error("Lease owner is required");

    return this.db.transaction(async (tx) => {
      const [candidate] = await tx
        .select()
        .from(jobs)
        .where(
          and(
            compatible(options),
            eq(jobs.status, "queued"),
            eq(jobs.engineId, engineId),
            lt(jobs.attemptCount, jobs.maxAttempts),
            sql`${jobs.availableAt} <= clock_timestamp()`,
            isCurrent,
          ),
        )
        .orderBy(asc(jobs.availableAt), asc(jobs.createdAt), asc(jobs.id))
        .limit(1)
        .for("update", { skipLocked: true });

      if (!candidate) return null;

      const token = randomUUID();
      const [job] = await tx
        .update(jobs)
        .set({
          status: "running",
          attemptCount: sql`${jobs.attemptCount} + 1`,
          leaseOwner: owner,
          leaseToken: token,
          leaseExpiresAt: deadline(leaseMs),
          startedAt: sql`clock_timestamp()`,
        })
        .where(eq(jobs.id, candidate.id))
        .returning();

      if (!job) throw new Error("Claim update returned no job");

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
        .for("update");
      const rows = await tx
        .update(jobs)
        .set({ leaseExpiresAt: deadline(leaseMs) })
        .where(and(liveLease(jobId, leaseToken), isCurrent))
        .returning({ id: jobs.id });
      return rows.length === 1;
    });
  }

  async recoverExpired(
    limit = 100,
    options: JobCompatibility & { engineId?: string; backoffMs?: number } = {},
  ): Promise<number> {
    positiveInteger(limit);
    const result = await this.db.execute(sql`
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

      if (!identity?.projectId) return false;

      // All producers/publishers use project -> state -> job lock order.
      const [project] = await tx
        .select()
        .from(projects)
        .where(eq(projects.id, identity.projectId))
        .for("update");

      if (!project) return false;

      const [state] = await tx
        .select()
        .from(states)
        .where(eq(states.projectId, identity.projectId))
        .for("update");
      const [job] = await tx
        .select()
        .from(jobs)
        .where(eq(jobs.id, jobId))
        .for("update");

      if (
        !state ||
        !job ||
        job.publicationMode !== "primary" ||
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
          status: current ? "succeeded" : "superseded",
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

      if (!version) throw new Error("Ruleset version disappeared");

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

  async requestShadow(
    primaryJobId: string,
    engineId: string,
    policyId = STUDIO_POLICY_ID,
    protocolVersion = LINT_PROTOCOL_VERSION,
  ) {
    if (!SHADOW_ENGINE_ID_PATTERN.test(engineId))
      throw new Error("Invalid shadow engine identity");

    positiveInteger(protocolVersion);
    return this.db.transaction(async (tx) => {
      await lockCatalogue(tx);
      const [source] = await tx
        .select()
        .from(jobs)
        .where(eq(jobs.id, primaryJobId));

      if (
        !source ||
        source.publicationMode !== "primary" ||
        source.projectId === null ||
        source.specRevision === null ||
        source.generation === null
      )
        return null;

      await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, source.projectId))
        .for("update");
      const [current] = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, primaryJobId), isCurrent));

      if (!current) return null;

      const [created] = await tx
        .insert(jobs)
        .values({
          projectId: source.projectId,
          requestId: randomUUID(),
          generation: source.generation,
          specRevision: source.specRevision,
          rulesetVersionId: source.rulesetVersionId,
          engineId,
          policyId,
          protocolVersion,
          publicationMode: "shadow",
          shadowOfJobId: source.id,
          maxAttempts: source.maxAttempts,
        })
        .onConflictDoNothing()
        .returning();

      if (created) return created;

      const [existing] = await tx
        .select()
        .from(jobs)
        .where(
          and(
            eq(jobs.shadowOfJobId, primaryJobId),
            eq(jobs.engineId, engineId),
            eq(jobs.policyId, policyId),
            eq(jobs.protocolVersion, protocolVersion),
          ),
        );
      return existing ?? null;
    });
  }

  async enqueueShadows(
    engineId: string,
    limit = 25,
    projectIds?: readonly string[],
  ) {
    if (projectIds && !projectIds.length) return 0;

    positiveInteger(limit);
    const sources = await this.db
      .select({ id: jobs.id })
      .from(jobs)
      .innerJoin(states, eq(states.requestedJobId, jobs.id))
      .innerJoin(
        schema.projectSpecRevisionsTable,
        and(
          eq(schema.projectSpecRevisionsTable.projectId, jobs.projectId),
          eq(schema.projectSpecRevisionsTable.revision, jobs.specRevision),
        ),
      )
      .innerJoin(versions, eq(versions.id, jobs.rulesetVersionId))
      .where(
        and(
          eq(jobs.publicationMode, "primary"),
          projectIds ? inArray(jobs.projectId, [...projectIds]) : undefined,
          isCurrent,
          isNotNull(versions.bundleKey),
          isNotNull(schema.projectSpecRevisionsTable.snapshotKey),
          sql`NOT EXISTS (SELECT 1 FROM lint_jobs shadow WHERE shadow.shadow_of_job_id = ${jobs.id} AND shadow.engine_id = ${engineId} AND shadow.policy_id = ${STUDIO_POLICY_ID} AND shadow.protocol_version = ${LINT_PROTOCOL_VERSION})`,
        ),
      )
      .orderBy(asc(jobs.createdAt), asc(jobs.id))
      .limit(limit);
    let count = 0;

    for (const source of sources)
      if (await this.requestShadow(source.id, engineId)) count++;

    return count;
  }

  /** Read only: compare linked executions, never the latest project display. */
  async compareShadows(
    engineId: string,
    projectIds: readonly string[],
    limit = 25,
  ) {
    if (!SHADOW_ENGINE_ID_PATTERN.test(engineId))
      throw new Error("Invalid shadow engine identity");

    if (
      !projectIds.length ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    )
      throw new Error("Explicit projects and a limit of 1..100 are required");

    const legacy = alias(jobs, "legacy"),
      legacyRevision = alias(
        schema.projectSpecRevisionsTable,
        "legacy_revision",
      ),
      shadowRevision = alias(
        schema.projectSpecRevisionsTable,
        "shadow_revision",
      ),
      legacyVersion = alias(versions, "legacy_version"),
      shadowVersion = alias(versions, "shadow_version");
    const rows = await this.db
      .select({
        shadow: jobs,
        legacy,
        legacyRevision,
        shadowRevision,
        legacyVersion,
        shadowVersion,
      })
      .from(jobs)
      .innerJoin(legacy, eq(legacy.id, jobs.shadowOfJobId))
      .leftJoin(
        legacyRevision,
        and(
          eq(legacyRevision.projectId, legacy.projectId),
          eq(legacyRevision.revision, legacy.specRevision),
        ),
      )
      .leftJoin(
        shadowRevision,
        and(
          eq(shadowRevision.projectId, jobs.projectId),
          eq(shadowRevision.revision, jobs.specRevision),
        ),
      )
      .leftJoin(legacyVersion, eq(legacyVersion.id, legacy.rulesetVersionId))
      .leftJoin(shadowVersion, eq(shadowVersion.id, jobs.rulesetVersionId))
      .where(
        and(
          eq(jobs.publicationMode, "shadow"),
          eq(legacy.publicationMode, "primary"),
          eq(jobs.engineId, engineId),
          inArray(jobs.projectId, [...projectIds]),
        ),
      )
      .orderBy(asc(jobs.createdAt), asc(jobs.id))
      .limit(limit);
    const evidence = (
      job: typeof jobs.$inferSelect,
      snapshotHash: string | null,
      bundleHash: string | null,
    ): LintAnalysisEvidence => ({
      jobId: job.id,
      projectId: job.projectId ?? "",
      revision: job.specRevision?.toString() ?? "",
      generation: job.generation?.toString() ?? "",
      snapshotHash,
      rulesetVersionId: job.rulesetVersionId,
      bundleHash,
      policyId: job.policyId,
      protocolVersion: job.protocolVersion,
      engineId: job.engineId,
      status: job.status,
      quality: job.resultQuality,
      raw: job.resultRawDiagnostics,
      studio: job.resultDiagnostics,
    });
    const comparisons = rows.map((row) =>
      compareLintAnalyses(
        evidence(
          row.legacy,
          row.legacyRevision?.contentHash ?? null,
          row.legacyVersion?.bundleHash ?? null,
        ),
        evidence(
          row.shadow,
          row.shadowRevision?.contentHash ?? null,
          row.shadowVersion?.bundleHash ?? null,
        ),
      ),
    );
    return {
      limit,
      counts: {
        identical: comparisons.filter((r) => r.status === "identical").length,
        different: comparisons.filter((r) => r.status === "different").length,
        notComparable: comparisons.filter((r) => r.status === "not-comparable")
          .length,
        unhealthy: comparisons.filter((r) => r.status === "unhealthy").length,
      },
      comparisons,
    };
  }

  async inputs(job: ClaimedLintJob) {
    if (job.projectId === null) {
      const [check] = await this.db
        .select({ snapshot: jobs.checkSnapshot, version: versions })
        .from(jobs)
        .innerJoin(versions, eq(versions.id, jobs.rulesetVersionId))
        .where(
          and(
            liveLease(job.id, job.leaseToken),
            eq(jobs.engineId, job.engineId),
            eq(jobs.protocolVersion, job.protocolVersion),
            eq(jobs.policyId, job.policyId),
            eq(jobs.publicationMode, "primary"),
            isCurrent,
          ),
        );

      if (!check) return null;

      const v = check.version;

      if (
        !check.snapshot ||
        !v.bundleBucket ||
        !v.bundleKey ||
        !v.bundleContentHash ||
        v.bundleBytes === null
      )
        throw new Error("Immutable check inputs are incomplete");

      return {
        snapshot: check.snapshot,
        bundle: {
          bucket: v.bundleBucket,
          key: v.bundleKey,
          versionId: v.bundleVersionId,
          contentHash: v.bundleContentHash,
          byteLength: v.bundleBytes,
        },
        bundleHash: v.bundleHash,
      };
    }

    const [row] = await this.db
      .select({ revision: schema.projectSpecRevisionsTable, version: versions })
      .from(jobs)
      .innerJoin(
        schema.projectSpecRevisionsTable,
        and(
          eq(schema.projectSpecRevisionsTable.projectId, jobs.projectId),
          eq(schema.projectSpecRevisionsTable.revision, jobs.specRevision),
        ),
      )
      .innerJoin(versions, eq(versions.id, jobs.rulesetVersionId))
      .where(
        and(
          liveLease(job.id, job.leaseToken),
          eq(jobs.engineId, job.engineId),
          eq(jobs.protocolVersion, job.protocolVersion),
          eq(jobs.policyId, job.policyId),
          eq(jobs.publicationMode, job.publicationMode),
          isCurrent,
        ),
      );

    if (!row) return null;

    const { revision: r, version: v } = row;

    if (
      !r.snapshotBucket ||
      !r.snapshotKey ||
      r.snapshotBytes === null ||
      !v.bundleBucket ||
      !v.bundleKey ||
      !v.bundleContentHash ||
      v.bundleBytes === null
    )
      throw new Error("Immutable job inputs are incomplete");

    return {
      snapshot: {
        bucket: r.snapshotBucket,
        key: r.snapshotKey,
        versionId: r.snapshotVersionId,
        contentHash: r.contentHash,
        byteLength: r.snapshotBytes,
      },
      bundle: {
        bucket: v.bundleBucket,
        key: v.bundleKey,
        versionId: v.bundleVersionId,
        contentHash: v.bundleContentHash,
        byteLength: v.bundleBytes,
      },
      bundleHash: v.bundleHash,
    };
  }

  async finishShadow(job: ClaimedLintJob, analysis: ShadowAnalysis) {
    if (
      job.publicationMode !== "shadow" ||
      !["complete", "degraded"].includes(analysis.quality)
    )
      throw new Error("Invalid shadow quality");

    return this.settleAttempt(job, analysis);
  }

  async failShadow(job: ClaimedLintJob, code: string, retryMs: number | null) {
    if (
      job.publicationMode !== "shadow" ||
      (retryMs !== null && (!Number.isSafeInteger(retryMs) || retryMs < 0))
    )
      throw new RangeError("Invalid shadow retry");

    return this.settleAttempt(job, undefined, { code, retryMs });
  }

  async finishPrimary(job: ClaimedLintJob, analysis: ShadowAnalysis) {
    if (
      job.publicationMode !== "primary" ||
      !["complete", "degraded"].includes(analysis.quality)
    )
      throw new Error("Invalid primary result");

    return this.settleAttempt(job, analysis);
  }

  async failPrimary(job: ClaimedLintJob, code: string, retryMs: number | null) {
    if (
      job.publicationMode !== "primary" ||
      (retryMs !== null && (!Number.isSafeInteger(retryMs) || retryMs < 0))
    )
      throw new Error("Invalid primary failure");

    return this.settleAttempt(job, undefined, { code, retryMs });
  }

  private async settleAttempt(
    job: ClaimedLintJob,
    analysis?: ShadowAnalysis,
    failure?: { code: string; retryMs: number | null },
  ) {
    return this.db.transaction(async (tx) => {
      await lockCatalogue(tx);

      if (job.projectId !== null) {
        await tx
          .select({ id: projects.id })
          .from(projects)
          .where(eq(projects.id, job.projectId))
          .for("update");
        await tx
          .select({ id: states.projectId })
          .from(states)
          .where(eq(states.projectId, job.projectId))
          .for("update");
      }

      await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(eq(jobs.id, job.id))
        .for("update");
      const [current] = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(and(eq(jobs.id, job.id), isCurrent));
      const retry =
        !analysis &&
        failure?.retryMs !== null &&
        job.attemptCount < job.maxAttempts;
      const status = !current
        ? "superseded"
        : analysis
          ? analysis.quality === "complete"
            ? "succeeded"
            : "degraded"
          : retry
            ? "queued"
            : "failed";
      const rows = await tx
        .update(jobs)
        .set({
          status,
          resultQuality: analysis?.quality ?? "failed",
          resultDiagnostics: analysis?.studio ?? null,
          resultRawDiagnostics: analysis?.raw ?? null,
          lastErrorCode:
            failure?.code ??
            (analysis?.quality === "degraded" ? "spectral-runtime" : null),
          lastErrorSummary: failure?.code ?? null,
          availableAt: retry
            ? deadline(failure!.retryMs!)
            : sql`${jobs.availableAt}`,
          finishedAt: status === "queued" ? null : sql`clock_timestamp()`,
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
        job.publicationMode === "primary" &&
        analysis?.quality === "complete"
      ) {
        const [version] = await tx
          .select({ rulesetId: versions.rulesetId })
          .from(versions)
          .where(eq(versions.id, job.rulesetVersionId));

        if (!version) throw new Error("Ruleset version disappeared");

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
}

/** Reuses the producer transaction so revision, metadata and request commit together. */
export async function requestLintInTransaction(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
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
    .for("update");

  if (!project) throw new Error("Lint project not found");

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
      existing.publicationMode !== "primary" ||
      existing.maxAttempts !== maxAttempts
    ) {
      throw new Error("Lint request identity conflict");
    }

    return projectJob(existing);
  }

  const [effective] = await tx
    .select({ id: effectiveVersionSql })
    .from(projects)
    .where(eq(projects.id, project.id));

  if (effective?.id && effective?.id !== input.rulesetVersionId)
    throw new Error("Lint ruleset version is not current");

  if (project.specRevision !== input.specRevision)
    throw new Error("Lint revision is not current");

  await tx
    .insert(states)
    .values({ projectId: input.projectId, lintedAt: new Date(0) })
    .onConflictDoNothing();
  const [state] = await tx
    .select()
    .from(states)
    .where(eq(states.projectId, input.projectId))
    .for("update");

  if (!state) throw new Error("Lint state disappeared");

  const [job] = await tx
    .insert(jobs)
    .values({
      ...input,
      maxAttempts,
      protocolVersion,
      publicationMode: "primary",
      generation: state.requestedGeneration + 1n,
    })
    .returning();

  if (!job) throw new Error("Lint request insert returned no job");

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
    .set({ status: "superseded", finishedAt: sql`clock_timestamp()` })
    .where(
      and(
        eq(jobs.projectId, input.projectId),
        eq(jobs.status, "queued"),
        sql`${jobs.id} <> ${job.id}`,
      ),
    );
  return projectJob(job);
}
