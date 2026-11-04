import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { projectsTable } from './project.schema';

export const projectSpecRevisionsTable = pgTable(
  'project_spec_revisions',
  {
    projectId: uuid('project_id')
      .notNull()
      .references(() => projectsTable.id, { onDelete: 'cascade' }),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    contentHash: text('content_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.revision] }),
    check('project_spec_revisions_positive', sql`${table.revision} > 0`),
    check(
      'project_spec_revisions_hash',
      sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);
