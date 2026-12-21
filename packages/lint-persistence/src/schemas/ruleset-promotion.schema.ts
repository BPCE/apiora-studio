import {
  boolean,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { projectsTable } from "./project.schema";
import { rulesetsTable } from "./ruleset.schema";
import { rulesetVersionsTable } from "./ruleset-version.schema";

export const rulesetActiveVersionsTable = pgTable(
  "ruleset_active_versions",
  {
    rulesetId: uuid("ruleset_id")
      .primaryKey()
      .references(() => rulesetsTable.id, { onDelete: "restrict" }),
    versionId: uuid("version_id").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.rulesetId, table.versionId],
      foreignColumns: [rulesetVersionsTable.rulesetId, rulesetVersionsTable.id],
    }),
  ],
);

export const rulesetPromotionsTable = pgTable(
  "ruleset_promotions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    rulesetId: uuid("ruleset_id")
      .notNull()
      .references(() => rulesetsTable.id, { onDelete: "restrict" }),
    versionId: uuid("version_id").notNull(),
    includeImplicit: boolean("include_implicit").notNull(),
    cursor: uuid("cursor"),
    parentId: uuid("parent_id").references(
      (): AnyPgColumn => rulesetPromotionsTable.id,
      { onDelete: "restrict" },
    ),
    availableAt: timestamp("available_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    targetProjectId: uuid("target_project_id").references(
      () => projectsTable.id,
      { onDelete: "cascade" },
    ),
    reason: text("reason").notNull().default("promotion"),
    readFailures: integer("read_failures").notNull().default(0),
    readFailure: text("read_failure"),
    leaseToken: uuid("lease_token"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.rulesetId, table.versionId],
      foreignColumns: [rulesetVersionsTable.rulesetId, rulesetVersionsTable.id],
    }),
    uniqueIndex("ruleset_promotions_retry_unique").on(
      table.parentId,
      table.targetProjectId,
    ),
    index("ruleset_promotions_pending").on(table.createdAt, table.id),
  ],
);
