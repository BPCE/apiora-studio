import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { rulesetsTable } from "./ruleset.schema";

export const rulesetVersionsTable = pgTable(
  "ruleset_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    rulesetId: uuid("ruleset_id")
      .notNull()
      .references(() => rulesetsTable.id, { onDelete: "restrict" }),
    bundleHash: text("bundle_hash").notNull(),
    bundleBucket: text("bundle_bucket"),
    bundleKey: text("bundle_key"),
    bundleVersionId: text("bundle_version_id"),
    bundleContentHash: text("bundle_content_hash"),
    bundleBytes: bigint("bundle_bytes", { mode: "number" }),
    commitSha: text("commit_sha"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("ruleset_versions_identity_unique").on(
      table.rulesetId,
      table.id,
    ),
    check(
      "ruleset_versions_object_valid",
      sql`(${table.bundleBucket} IS NULL AND ${table.bundleKey} IS NULL AND ${table.bundleContentHash} IS NULL AND ${table.bundleBytes} IS NULL AND ${table.bundleVersionId} IS NULL) OR (${table.bundleBucket} IS NOT NULL AND ${table.bundleKey} IS NOT NULL AND ${table.bundleContentHash} IS NOT NULL AND ${table.bundleContentHash} ~ '^[0-9a-f]{64}$' AND ${table.bundleBytes} IS NOT NULL AND ${table.bundleBytes} > 0)`,
    ),
    uniqueIndex("ruleset_versions_content_unique").on(
      table.rulesetId,
      table.bundleHash,
    ),
    check("ruleset_versions_hash", sql`${table.bundleHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
