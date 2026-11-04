import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { lintJobsTable } from './lint-job.schema';
import { projectsTable } from './project.schema';
import { rulesetVersionsTable } from './ruleset-version.schema';

export const projectLintStateTable = pgTable(
  'project_lint_state',
  {
    projectId: uuid('project_id')
      .primaryKey()
      .references(() => projectsTable.id, { onDelete: 'cascade' }),
    requestedGeneration: bigint('requested_generation', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    requestedJobId: uuid('requested_job_id').references(
      () => lintJobsTable.id,
      {
        onDelete: 'set null',
      },
    ),
    publishedGeneration: bigint('published_generation', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    publishedJobId: uuid('published_job_id').references(
      () => lintJobsTable.id,
      {
        onDelete: 'set null',
      },
    ),
    publishedSpecRevision: bigint('published_spec_revision', {
      mode: 'bigint',
    }),
    publishedRulesetVersionId: uuid('published_ruleset_version_id').references(
      () => rulesetVersionsTable.id,
      { onDelete: 'restrict' },
    ),
    publishedEngineId: text('published_engine_id'),
    publishedPolicyId: text('published_policy_id'),
    lintedAt: timestamp('linted_at', { withTimezone: true }).notNull(),
    hasErrors: boolean('has_errors').notNull().default(false),
    diagnostics: jsonb('diagnostics').notNull().default([]),
    rulesetId: uuid('ruleset_id'),
  },
  (table) => [
    check(
      'project_lint_state_generations_valid',
      sql`${table.publishedGeneration} >= 0 AND ${table.requestedGeneration} >= ${table.publishedGeneration}`,
    ),
  ],
);
