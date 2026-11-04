import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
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
    saveRequestId: uuid('save_request_id'),
    requestHash: text('request_hash'),
    expectedRevision: bigint('expected_revision', { mode: 'bigint' }),
    snapshotBucket: text('snapshot_bucket'),
    snapshotKey: text('snapshot_key'),
    snapshotVersionId: text('snapshot_version_id'),
    snapshotBytes: integer('snapshot_bytes'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique('project_spec_revisions_save_request').on(
      table.projectId,
      table.saveRequestId,
    ),
    check(
      'project_spec_revisions_save_identity',
      sql`
      (${table.saveRequestId} IS NULL AND ${table.requestHash} IS NULL AND ${table.expectedRevision} IS NULL)
      OR (${table.saveRequestId} IS NOT NULL AND ${table.requestHash} IS NOT NULL
        AND ${table.requestHash} ~ '^[0-9a-f]{64}$' AND ${table.expectedRevision} IS NOT NULL
        AND ${table.expectedRevision} = ${table.revision} - 1 AND ${table.snapshotKey} IS NOT NULL)`,
    ),
    primaryKey({ columns: [table.projectId, table.revision] }),
    check(
      'project_spec_revisions_snapshot_reference',
      sql`(${table.snapshotBucket} IS NULL AND ${table.snapshotKey} IS NULL AND ${table.snapshotVersionId} IS NULL AND ${table.snapshotBytes} IS NULL)
        OR (${table.snapshotBucket} IS NOT NULL AND length(${table.snapshotBucket}) > 0
          AND ${table.snapshotKey} IS NOT NULL AND length(${table.snapshotKey}) > 0
          AND ${table.snapshotBytes} IS NOT NULL AND ${table.snapshotBytes} >= 0
          AND (${table.snapshotVersionId} IS NULL OR length(${table.snapshotVersionId}) > 0))`,
    ),
    check('project_spec_revisions_positive', sql`${table.revision} > 0`),
    check(
      'project_spec_revisions_hash',
      sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);
