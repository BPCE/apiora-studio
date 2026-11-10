import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { LintJobAdapter } from "@apiora/lint-persistence";
import * as schema from "@apiora/lint-persistence/schema";

export function connectQueue(databaseUrl: string, threads: number) {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: threads + 2,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 5000,
  });
  pool.on("error", () =>
    process.stderr.write(
      JSON.stringify({ event: "postgres-pool-error" }) + "\n",
    ),
  );
  return { pool, queue: new LintJobAdapter(drizzle(pool, { schema })) };
}
