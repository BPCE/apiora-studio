import * as pg from 'pg';

type PgPool = InstanceType<typeof pg.Pool>;

export class TestDatabaseManager {
  private pool: PgPool | null = null;

  async start(): Promise<string> {
    const databaseUrl =
      process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('E2E_DATABASE_URL or DATABASE_URL is required');
    }

    this.pool = new pg.Pool({ connectionString: databaseUrl });
    await this.assertSchemaIsReady();
    return databaseUrl;
  }

  async clean(): Promise<void> {
    if (!this.pool) {
      return;
    }

    const tablesResult = await this.pool.query<{
      tablename: string;
    }>(`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename NOT IN ('drizzle_migrations');
    `);

    if (tablesResult.rows.length === 0) {
      return;
    }

    const quotedTables = tablesResult.rows
      .map(({ tablename }) => `"public"."${tablename}"`)
      .join(', ');

    await this.pool.query(
      `TRUNCATE TABLE ${quotedTables} RESTART IDENTITY CASCADE;`,
    );
  }

  private async assertSchemaIsReady(): Promise<void> {
    if (!this.pool) {
      return;
    }

    const result = await this.pool.query<{
      tablename: string;
    }>(`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
      LIMIT 1;
    `);

    if (result.rows.length === 0) {
      throw new Error(
        'Schema provisioning failed: no tables found in public schema after migrations.',
      );
    }
  }

  async stop(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
    this.pool = null;
  }
}
