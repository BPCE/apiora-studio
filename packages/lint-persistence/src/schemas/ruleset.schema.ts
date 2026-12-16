import { sql } from "drizzle-orm";
import {
  boolean,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const rulesetSourceEnum = pgEnum("ruleset_source", [
  "builtin",
  "uploaded",
]);

export const rulesetsTable = pgTable(
  "rulesets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description").notNull().default(""),
    source: rulesetSourceEnum("source").notNull().default("uploaded"),
    isPlatformDefault: boolean("is_platform_default").notNull().default(false),
    storageKey: text("storage_key").notNull(),
    repoUrl: text("repo_url"),
    ref: text("ref"),
    entryPath: text("entry_path"),
    commitSha: text("commit_sha"),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("rulesets_slug_unique").on(table.slug),
    uniqueIndex("rulesets_one_platform_default")
      .on(table.isPlatformDefault)
      .where(sql`${table.isPlatformDefault} = true`),
  ],
);
