import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { ImmutableObjectReference } from "@apiora/lint-storage";
import type { OpenApiDiagnostic } from "@apiora/oas-diagnostics";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { workspacesTable } from "./workspace.schema";
import { projectsTable } from "./project.schema";
import { projectSpecRevisionsTable } from "./project-spec-revision.schema";
import { rulesetVersionsTable } from "./ruleset-version.schema";

export const lintJobStatusEnum = pgEnum("lint_job_status", [
  "queued",
  "running",
  "succeeded",
  "degraded",
  "failed",
  "superseded",
]);

export const lintJobsTable = pgTable(
  "lint_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id").references(() => projectsTable.id, {
      onDelete: "cascade",
    }),
    requestId: uuid("request_id").notNull(),
    workspaceId: uuid("workspace_id").references(() => workspacesTable.id, {
      onDelete: "cascade",
    }),
    checkSnapshot: jsonb("check_snapshot").$type<ImmutableObjectReference>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    generation: bigint("generation", { mode: "bigint" }),
    specRevision: bigint("spec_revision", { mode: "bigint" }),
    rulesetVersionId: uuid("ruleset_version_id")
      .notNull()
      .references(() => rulesetVersionsTable.id, { onDelete: "restrict" }),
    engineId: text("engine_id").notNull(),
    policyId: text("policy_id").notNull(),
    protocolVersion: integer("protocol_version").notNull().default(1),
    publicationMode: text("publication_mode")
      .$type<"primary" | "shadow">()
      .notNull()
      .default("primary"),
    shadowOfJobId: uuid("shadow_of_job_id").references(
      (): AnyPgColumn => lintJobsTable.id,
      { onDelete: "cascade" },
    ),
    resultQuality: text("result_quality").$type<
      "complete" | "degraded" | "failed"
    >(),
    resultDiagnostics: jsonb("result_diagnostics").$type<OpenApiDiagnostic[]>(),
    resultRawDiagnostics: jsonb("result_raw_diagnostics").$type<
      OpenApiDiagnostic[]
    >(),
    lastErrorCode: text("last_error_code"),
    lastErrorSummary: text("last_error_summary"),
    status: lintJobStatusEnum("status").notNull().default("queued"),
    availableAt: timestamp("available_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    attemptCount: integer("attempt_count").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    leaseOwner: text("lease_owner"),
    leaseToken: uuid("lease_token"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("lint_jobs_request_unique").on(
      table.projectId,
      table.requestId,
    ),
    uniqueIndex("lint_jobs_check_request_unique")
      .on(table.workspaceId, table.requestId)
      .where(sql`${table.projectId} IS NULL`),
    check(
      "lint_jobs_input_shape",
      sql`(${table.projectId} IS NOT NULL AND ${table.generation} IS NOT NULL AND ${table.specRevision} IS NOT NULL AND ${table.workspaceId} IS NULL AND ${table.checkSnapshot} IS NULL AND ${table.expiresAt} IS NULL) OR (${table.projectId} IS NULL AND ${table.generation} IS NULL AND ${table.specRevision} IS NULL AND ${table.workspaceId} IS NOT NULL AND ${table.checkSnapshot} IS NOT NULL AND ${table.expiresAt} IS NOT NULL AND ${table.publicationMode} = 'primary')`,
    ),
    uniqueIndex("lint_jobs_generation_unique")
      .on(table.projectId, table.generation)
      .where(sql`${table.publicationMode} = 'primary'`),
    uniqueIndex("lint_jobs_shadow_unique")
      .on(
        table.shadowOfJobId,
        table.engineId,
        table.policyId,
        table.protocolVersion,
      )
      .where(sql`${table.publicationMode} = 'shadow'`),
    check("lint_jobs_protocol_valid", sql`${table.protocolVersion} > 0`),
    check(
      "lint_jobs_mode_valid",
      sql`(${table.publicationMode} = 'primary' AND ${table.shadowOfJobId} IS NULL) OR (${table.publicationMode} = 'shadow' AND ${table.shadowOfJobId} IS NOT NULL)`,
    ),
    check(
      "lint_jobs_quality_valid",
      sql`${table.resultQuality} IS NULL OR ${table.resultQuality} IN ('complete','degraded','failed')`,
    ),
    check(
      "lint_jobs_shadow_result_valid",
      sql`${table.publicationMode} <> 'shadow' OR
      CASE ${table.status}::text
        WHEN 'succeeded' THEN ${table.resultQuality} IS NOT DISTINCT FROM 'complete' AND ${table.resultDiagnostics} IS NOT NULL AND ${table.resultRawDiagnostics} IS NOT NULL
        WHEN 'degraded' THEN ${table.resultQuality} IS NOT DISTINCT FROM 'degraded' AND ${table.resultDiagnostics} IS NOT NULL AND ${table.resultRawDiagnostics} IS NOT NULL
        WHEN 'failed' THEN ${table.resultQuality} IS NOT DISTINCT FROM 'failed'
        ELSE true END`,
    ),
    foreignKey({
      columns: [table.projectId, table.specRevision],
      foreignColumns: [
        projectSpecRevisionsTable.projectId,
        projectSpecRevisionsTable.revision,
      ],
    }),
    index("lint_jobs_claim_idx")
      .on(table.engineId, table.availableAt, table.createdAt, table.id)
      .where(sql`${table.status} = 'queued'`),
    index("lint_jobs_expired_idx")
      .on(table.leaseExpiresAt, table.id)
      .where(sql`${table.status} = 'running'`),
    check("lint_jobs_generation_positive", sql`${table.generation} > 0`),
    check(
      "lint_jobs_attempts_valid",
      sql`${table.maxAttempts} > 0 AND ${table.attemptCount} >= 0 AND ${table.attemptCount} <= ${table.maxAttempts}`,
    ),
    check(
      "lint_jobs_engine_policy_nonempty",
      sql`length(trim(${table.engineId})) > 0 AND length(trim(${table.policyId})) > 0`,
    ),
    check(
      "lint_jobs_lease_valid",
      sql`(
    ${table.status} = 'running' AND ${table.leaseOwner} IS NOT NULL AND length(trim(${table.leaseOwner})) > 0 AND ${table.leaseToken} IS NOT NULL AND ${table.leaseExpiresAt} IS NOT NULL
  ) OR (
    ${table.status} <> 'running' AND ${table.leaseOwner} IS NULL AND ${table.leaseToken} IS NULL AND ${table.leaseExpiresAt} IS NULL
  )`,
    ),
    check(
      "lint_jobs_finished_valid",
      sql`(${table.status} IN ('queued', 'running')) = (${table.finishedAt} IS NULL)`,
    ),
  ],
);
