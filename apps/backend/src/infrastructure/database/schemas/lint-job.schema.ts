import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { projectsTable } from './project.schema';
import { projectSpecRevisionsTable } from './project-spec-revision.schema';
import { rulesetVersionsTable } from './ruleset-version.schema';

export const lintJobStatusEnum = pgEnum('lint_job_status', [
  'queued',
  'running',
  'succeeded',
  'failed',
  'superseded',
]);

export const lintJobsTable = pgTable(
  'lint_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projectsTable.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id').notNull(),
    generation: bigint('generation', { mode: 'bigint' }).notNull(),
    specRevision: bigint('spec_revision', { mode: 'bigint' }).notNull(),
    rulesetVersionId: uuid('ruleset_version_id')
      .notNull()
      .references(() => rulesetVersionsTable.id, { onDelete: 'restrict' }),
    engineId: text('engine_id').notNull(),
    policyId: text('policy_id').notNull(),
    status: lintJobStatusEnum('status').notNull().default('queued'),
    availableAt: timestamp('available_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    attemptCount: integer('attempt_count').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    leaseOwner: text('lease_owner'),
    leaseToken: uuid('lease_token'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('lint_jobs_request_unique').on(
      table.projectId,
      table.requestId,
    ),
    uniqueIndex('lint_jobs_generation_unique').on(
      table.projectId,
      table.generation,
    ),
    foreignKey({
      columns: [table.projectId, table.specRevision],
      foreignColumns: [
        projectSpecRevisionsTable.projectId,
        projectSpecRevisionsTable.revision,
      ],
    }),
    index('lint_jobs_claim_idx')
      .on(table.engineId, table.availableAt, table.createdAt, table.id)
      .where(sql`${table.status} = 'queued'`),
    index('lint_jobs_expired_idx')
      .on(table.leaseExpiresAt, table.id)
      .where(sql`${table.status} = 'running'`),
    check('lint_jobs_generation_positive', sql`${table.generation} > 0`),
    check(
      'lint_jobs_attempts_valid',
      sql`${table.maxAttempts} > 0 AND ${table.attemptCount} >= 0 AND ${table.attemptCount} <= ${table.maxAttempts}`,
    ),
    check(
      'lint_jobs_engine_policy_nonempty',
      sql`length(trim(${table.engineId})) > 0 AND length(trim(${table.policyId})) > 0`,
    ),
    check(
      'lint_jobs_lease_valid',
      sql`(
    ${table.status} = 'running' AND ${table.leaseOwner} IS NOT NULL AND length(trim(${table.leaseOwner})) > 0 AND ${table.leaseToken} IS NOT NULL AND ${table.leaseExpiresAt} IS NOT NULL
  ) OR (
    ${table.status} <> 'running' AND ${table.leaseOwner} IS NULL AND ${table.leaseToken} IS NULL AND ${table.leaseExpiresAt} IS NULL
  )`,
    ),
    check(
      'lint_jobs_finished_valid',
      sql`(${table.status} IN ('queued', 'running')) = (${table.finishedAt} IS NULL)`,
    ),
  ],
);
