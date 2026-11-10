import { sql } from "drizzle-orm";

import type { drizzle } from "drizzle-orm/node-postgres";

import type * as schema from "./schema";

type Database = ReturnType<typeof drizzle<typeof schema>>;

export type CatalogueTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];

// Shared by producers/publishers before locking projects. Exclusive promotions are short,
// and never acquire project locks. Also serializes platform-default changes across pods.
export async function lockCatalogue(
  tx: CatalogueTransaction,
  exclusive = false,
) {
  await tx.execute(
    exclusive
      ? sql`SELECT pg_advisory_xact_lock(471829361)`
      : sql`SELECT pg_advisory_xact_lock_shared(471829361)`,
  );
}

export const effectiveVersionSql = sql<string | null>`(
  SELECT a.version_id FROM ruleset_active_versions a
  WHERE a.ruleset_id = COALESCE(projects.active_ruleset_id,
    (SELECT id FROM rulesets WHERE is_platform_default = true))
)`;
