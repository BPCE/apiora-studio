import { sql } from 'drizzle-orm';
import {
  check,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { rulesetsTable } from './ruleset.schema';

export const rulesetVersionsTable = pgTable(
  'ruleset_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    rulesetId: uuid('ruleset_id')
      .notNull()
      .references(() => rulesetsTable.id, { onDelete: 'restrict' }),
    bundleHash: text('bundle_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('ruleset_versions_content_unique').on(
      table.rulesetId,
      table.bundleHash,
    ),
    check('ruleset_versions_hash', sql`${table.bundleHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
