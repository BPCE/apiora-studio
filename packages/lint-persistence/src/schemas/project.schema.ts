import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { rulesetsTable } from "./ruleset.schema";
import { workspacesTable } from "./workspace.schema";

export const projectTypeEnum = pgEnum("project_type", [
  "rest",
  "asyncapi",
  "arazzo",
]);

export const specFamilyEnum = pgEnum("spec_family", [
  "openapi",
  "asyncapi",
  "arazzo",
]);

export const projectStepEnum = pgEnum("project_step", [
  "info",
  "needs",
  "paths",
  "modeling",
  "security",
  "endpoints",
]);

export const projectsTable = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspacesTable.id, { onDelete: "cascade" }),
    specRevision: bigint("spec_revision", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    title: text("title").notNull(),
    slug: text("slug").notNull(),
    description: text("description").notNull().default(""),
    projectType: projectTypeEnum("project_type").notNull().default("rest"),
    specFamily: specFamilyEnum("spec_family").notNull().default("openapi"),
    specVersion: text("spec_version").notNull().default("3.0.3"),
    documentVersion: text("document_version").notNull().default("1.0.0"),
    currentStep: projectStepEnum("current_step").notNull().default("info"),
    activeRulesetId: uuid("active_ruleset_id").references(
      () => rulesetsTable.id,
      { onDelete: "restrict" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "projects_spec_revision_nonnegative",
      sql`${table.specRevision} >= 0`,
    ),
    uniqueIndex("projects_workspace_identity_unique").on(
      table.workspaceId,
      table.slug,
      table.specVersion,
      table.documentVersion,
    ),
    index("projects_workspace_updated_idx").on(
      table.workspaceId,
      table.updatedAt,
    ),
    index("projects_active_ruleset_idx").on(table.activeRulesetId),
  ],
);
