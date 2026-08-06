import { boolean, jsonb, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { projectsTable } from './project.schema';

export const projectLintStateTable = pgTable('project_lint_state', {
  projectId: uuid('project_id')
    .primaryKey()
    .references(() => projectsTable.id, { onDelete: 'cascade' }),
  lintedAt: timestamp('linted_at', { withTimezone: true }).notNull(),
  hasErrors: boolean('has_errors').notNull().default(false),
  diagnostics: jsonb('diagnostics').notNull().default([]),
  rulesetId: uuid('ruleset_id'),
});
