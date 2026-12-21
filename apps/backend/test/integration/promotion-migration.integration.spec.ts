import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as pg from 'pg';

it('upgrades leased and completed promotions atomically and accepts old writers during rollout', async () => {
  const postgres = await new PostgreSqlContainer('postgres:16-alpine').start();
  const pool = new pg.Pool({ connectionString: postgres.getConnectionUri() });
  const migrationsFolder = await mkdtemp(
    join(tmpdir(), 'promotion-migration-'),
  );
  try {
    await cp(resolve(__dirname, '../../drizzle'), migrationsFolder, {
      recursive: true,
    });
    const journalPath = join(migrationsFolder, 'meta/_journal.json');
    const journal = JSON.parse(await readFile(journalPath, 'utf8'));
    const through = async (count: number) => {
      await writeFile(
        journalPath,
        JSON.stringify({
          ...journal,
          entries: journal.entries.slice(0, count),
        }),
      );
      await migrate(drizzle(pool), { migrationsFolder });
    };
    await through(18); // 0000 through 0017
    const rulesetId = randomUUID();
    const versionId = randomUUID();
    const token = randomUUID();
    await pool.query(
      "INSERT INTO rulesets(id,name,slug,storage_key) VALUES($1,'Catalogue','catalogue','catalogue.yaml')",
      [rulesetId],
    );
    await pool.query(
      "INSERT INTO ruleset_versions(id,ruleset_id,bundle_hash) VALUES($1,$2,repeat('a',64))",
      [versionId, rulesetId],
    );
    const oldInsert = () =>
      pool.query(
        'INSERT INTO ruleset_promotions(ruleset_id,version_id,include_implicit) VALUES($1,$2,true) RETURNING id',
        [rulesetId, versionId],
      );
    const leased = (await oldInsert()).rows[0].id;
    const completed = (await oldInsert()).rows[0].id;
    await pool.query(
      "UPDATE ruleset_promotions SET cursor=$1,lease_token=$2,lease_expires_at=now()+interval '1 minute' WHERE id=$3",
      [randomUUID(), token, leased],
    );
    await pool.query(
      'UPDATE ruleset_promotions SET completed_at=now() WHERE id=$1',
      [completed],
    );
    const oldRead = async () =>
      (
        await pool.query(
          'SELECT id,cursor,lease_token,lease_expires_at,completed_at FROM ruleset_promotions ORDER BY id',
        )
      ).rows;
    const before = await oldRead();
    const file = join(migrationsFolder, '0018_promotion_read_recovery.sql');
    const sql = await readFile(file, 'utf8');
    await writeFile(file, sql + '\n--> statement-breakpoint\nSELECT 1/0;');
    await expect(through(19)).rejects.toMatchObject({
      cause: { code: '22012' },
    });
    expect(
      (
        await pool.query(
          "SELECT column_name FROM information_schema.columns WHERE table_name='ruleset_promotions' AND column_name IN ('read_failure','read_failures')",
        )
      ).rows,
    ).toEqual([]);
    expect(await oldRead()).toEqual(before);

    await writeFile(file, sql);
    await through(19);
    expect(await oldRead()).toEqual(before);
    await oldInsert();
    expect(
      (
        await pool.query(
          'SELECT read_failures,read_failure FROM ruleset_promotions',
        )
      ).rows,
    ).toEqual(Array(3).fill({ read_failures: 0, read_failure: null }));
    await pool.query(
      "UPDATE ruleset_promotions SET read_failures=1,read_failure='missing' WHERE id=$1",
      [leased],
    );
    const renewal = await pool.query(
      "UPDATE ruleset_promotions SET lease_expires_at=now()+interval '1 minute' WHERE id=$1 AND lease_token=$2 AND completed_at IS NULL RETURNING read_failures,read_failure",
      [leased, token],
    );
    expect(renewal.rows).toEqual([
      { read_failures: 1, read_failure: 'missing' },
    ]);
  } finally {
    await pool.end();
    await postgres.stop();
    await rm(migrationsFolder, { recursive: true, force: true });
  }
});
