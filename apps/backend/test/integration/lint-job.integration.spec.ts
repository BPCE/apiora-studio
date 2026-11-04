import { randomUUID } from 'node:crypto';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as pg from 'pg';

import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';

import { LintJobAdapter } from '@infrastructure/database/lint-job.adapter';
import * as schema from '@infrastructure/database/schema';

import type { LintRequest } from '@modules/project/domain/ports/lint-job.port';

const diagnostics = [
  {
    code: 'business',
    severity: 'error' as const,
    path: '#/info',
    message: 'Reference diagnostic',
  },
];
const newerDiagnostics = [{ ...diagnostics[0], message: 'New revision' }];
const migrationsFolder = resolve(__dirname, '../../drizzle');

describe('Lint job PostgreSQL foundations (isolated container)', () => {
  let container: StartedPostgreSqlContainer | undefined;
  let pool: pg.Pool;
  let first: LintJobAdapter;
  let second: LintJobAdapter;
  let input: LintRequest;
  let legacyAfterMigration: Record<string, unknown>;

  beforeAll(async () => {
    // Never reads DATABASE_URL / E2E_DATABASE_URL and never uses the development DB.
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('lint_jobs_test')
      .start();
    pool = new pg.Pool({
      connectionString: container.getConnectionUri(),
      max: 8,
    });
    const db = drizzle(pool, { schema });
    const oldMigrations = await mkdtemp(
      join(tmpdir(), 'apiora-old-migrations-'),
    );
    try {
      const journal = JSON.parse(
        await readFile(join(migrationsFolder, 'meta/_journal.json'), 'utf8'),
      ) as { entries: { tag: string }[] };
      journal.entries = journal.entries.filter(
        ({ tag }) => Number.parseInt(tag, 10) < 11,
      );
      await mkdir(join(oldMigrations, 'meta'));
      await writeFile(
        join(oldMigrations, 'meta/_journal.json'),
        JSON.stringify(journal),
      );
      for (const { tag } of journal.entries)
        await copyFile(
          join(migrationsFolder, `${tag}.sql`),
          join(oldMigrations, `${tag}.sql`),
        );
      await migrate(db, { migrationsFolder: oldMigrations });
      const workspaceId = randomUUID();
      const projectId = randomUUID();
      await pool.query(
        `INSERT INTO workspaces (id,name,slug,email,password_hash) VALUES ($1,'Legacy','legacy','legacy@example.com','unused')`,
        [workspaceId],
      );
      await pool.query(
        `INSERT INTO projects (id,workspace_id,title,slug) VALUES ($1,$2,'Legacy','legacy')`,
        [projectId, workspaceId],
      );
      await pool.query(
        `INSERT INTO project_lint_state (project_id,linted_at,has_errors,diagnostics) VALUES ($1,'2026-01-01',true,$2)`,
        [projectId, JSON.stringify(diagnostics)],
      );
      await migrate(db, { migrationsFolder });
      await migrate(db, { migrationsFolder }); // Journal makes application idempotent.
      legacyAfterMigration = (
        await pool.query(
          'SELECT s.*, p.spec_revision FROM project_lint_state s JOIN projects p ON p.id=s.project_id WHERE p.id=$1',
          [projectId],
        )
      ).rows[0] as Record<string, unknown>;
    } finally {
      await rm(oldMigrations, { recursive: true, force: true });
    }
    first = new LintJobAdapter(db);
    second = new LintJobAdapter(drizzle(pool, { schema }));
  });

  afterAll(async () => {
    if (pool) await pool.end();
    await container?.stop();
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE workspaces, rulesets CASCADE');
    const workspaceId = randomUUID();
    const projectId = randomUUID();
    const rulesetId = randomUUID();
    const rulesetVersionId = randomUUID();
    await pool.query(
      `INSERT INTO workspaces (id,name,slug,email,password_hash) VALUES ($1,'Test','test','test@example.com','unused')`,
      [workspaceId],
    );
    await pool.query(
      `INSERT INTO projects (id,workspace_id,title,slug,spec_revision) VALUES ($1,$2,'Test','test',1)`,
      [projectId, workspaceId],
    );
    await pool.query(
      `INSERT INTO project_spec_revisions (project_id,revision,content_hash) VALUES ($1,1,$2),($1,2,$3)`,
      [projectId, 'a'.repeat(64), 'b'.repeat(64)],
    );
    await pool.query(
      `INSERT INTO rulesets (id,name,slug,storage_key) VALUES ($1,'Test','test','unused')`,
      [rulesetId],
    );
    await pool.query(
      `INSERT INTO ruleset_versions (id,ruleset_id,bundle_hash) VALUES ($1,$2,$3)`,
      [rulesetVersionId, rulesetId, 'c'.repeat(64)],
    );
    input = {
      projectId,
      requestId: randomUUID(),
      specRevision: 1n,
      rulesetVersionId,
      engineId: 'engine-v1',
      policyId: 'studio-v1',
    };
  });

  const state = async () =>
    (
      await pool.query('SELECT * FROM project_lint_state WHERE project_id=$1', [
        input.projectId,
      ])
    ).rows[0] as Record<string, unknown>;
  const expire = async (id: string) => {
    await pool.query(
      `UPDATE lint_jobs SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1`,
      [id],
    );
  };
  const claim = async (adapter = first) => {
    const job = await adapter.claim('pod', input.engineId, 60000);
    if (!job) throw new Error('Expected a claimed job');
    return job;
  };

  it('stores exact immutable snapshot references and rejects incomplete references', async () => {
    const reference = {
      bucket: 'test-snapshots',
      key: `projects/${input.projectId}/snapshots/${'d'.repeat(64)}.yaml`,
      versionId: 's3-version-1',
      bytes: 42,
    };
    await pool.query(
      `INSERT INTO project_spec_revisions
        (project_id,revision,content_hash,snapshot_bucket,snapshot_key,snapshot_version_id,snapshot_bytes)
       VALUES ($1,3,$2,$3,$4,$5,$6)`,
      [
        input.projectId,
        'd'.repeat(64),
        reference.bucket,
        reference.key,
        reference.versionId,
        reference.bytes,
      ],
    );
    const stored = await pool.query(
      'SELECT * FROM project_spec_revisions WHERE project_id=$1 AND revision=3',
      [input.projectId],
    );
    expect(stored.rows[0]).toMatchObject({
      content_hash: 'd'.repeat(64),
      snapshot_bucket: reference.bucket,
      snapshot_key: reference.key,
      snapshot_version_id: reference.versionId,
      snapshot_bytes: reference.bytes,
    });
    for (const [bucket, key, version, bytes] of [
      ['bucket', null, null, 42],
      [null, null, 'version', null],
      ['bucket', 'key', null, -1],
      ['bucket', 'key', '', 42],
      ['bucket', 'key', null, null],
    ]) {
      await expect(
        pool.query(
          `INSERT INTO project_spec_revisions
          (project_id,revision,content_hash,snapshot_bucket,snapshot_key,snapshot_version_id,snapshot_bytes)
         VALUES ($1,4,$2,$3,$4,$5,$6)`,
          [input.projectId, 'e'.repeat(64), bucket, key, version, bytes],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    }
    await expect(
      pool.query(
        `UPDATE project_spec_revisions SET snapshot_key='changed' WHERE project_id=$1 AND revision=3`,
        [input.projectId],
      ),
    ).rejects.toMatchObject({ code: '55000' });
    const legacy = await pool.query(
      'SELECT snapshot_key FROM project_spec_revisions WHERE project_id=$1 AND revision=1',
      [input.projectId],
    );
    expect(legacy.rows[0]).toEqual({ snapshot_key: null });
  });

  it('applies additive migrations twice and preserves historical diagnostics', () => {
    expect(legacyAfterMigration).toMatchObject({
      diagnostics,
      has_errors: true,
      spec_revision: '0',
      requested_generation: '0',
      published_generation: '0',
    });
    expect(legacyAfterMigration.linted_at).toEqual(new Date('2026-01-01'));
  });

  it('does not give the same job to two concurrent consumers', async () => {
    await first.request(input);
    const claimed = await Promise.all([
      first.claim('pod-a', input.engineId, 60000),
      second.claim('pod-b', input.engineId, 60000),
    ]);
    expect(claimed.filter(Boolean)).toHaveLength(1);
  });

  it('skips a locked job instead of waiting behind another pod', async () => {
    const queued = await first.request(input);
    const lock = await pool.connect();
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT id FROM lint_jobs WHERE id=$1 FOR UPDATE', [
        queued.id,
      ]);
      expect(await second.claim('other-pod', input.engineId, 60000)).toBeNull();
    } finally {
      await lock.query('ROLLBACK');
      lock.release();
    }
    expect((await claim()).id).toBe(queued.id);
  });

  it('recovers expired work, changes the attempt token and rejects the old worker', async () => {
    await first.request(input);
    const old = await claim();
    await expire(old.id);
    expect(await first.renew(old.id, old.leaseToken, 60000)).toBe(false);
    expect(await first.publish(old.id, old.leaseToken, diagnostics)).toBe(
      false,
    );
    const recovered = await Promise.all([
      first.recoverExpired(),
      second.recoverExpired(),
    ]);
    expect(recovered.reduce((a, b) => a + b, 0)).toBe(1);
    const next = await claim(second);
    expect(next.id).toBe(old.id);
    expect(next.attemptCount).toBe(2);
    expect(next.leaseToken).not.toBe(old.leaseToken);
    expect(await first.publish(old.id, old.leaseToken, diagnostics)).toBe(
      false,
    );
    expect(await first.renew(old.id, old.leaseToken, 60000)).toBe(false);
    expect(
      await second.publish(next.id, next.leaseToken, newerDiagnostics),
    ).toBe(true);
    expect((await state()).diagnostics).toEqual(newerDiagnostics);
  });

  it('renews only a live lease owned by the current attempt', async () => {
    await first.request(input);
    const job = await claim();
    expect(await first.renew(job.id, randomUUID(), 120000)).toBe(false);
    expect(await first.renew(job.id, job.leaseToken, 120000)).toBe(true);
    const row = (
      await pool.query('SELECT lease_expires_at FROM lint_jobs WHERE id=$1', [
        job.id,
      ])
    ).rows[0] as { lease_expires_at: Date };
    expect(row.lease_expires_at.getTime()).toBeGreaterThan(
      job.leaseExpiresAt.getTime(),
    );
  });

  it('does not let revision N overwrite published diagnostics for N+1', async () => {
    await first.request(input);
    const old = await claim();
    await pool.query('UPDATE projects SET spec_revision=2 WHERE id=$1', [
      input.projectId,
    ]);
    const nextRequest = await first.request({
      ...input,
      requestId: randomUUID(),
      specRevision: 2n,
    });
    const next = await claim(second);
    expect(next.id).toBe(nextRequest.id);
    expect(
      await second.publish(next.id, next.leaseToken, newerDiagnostics),
    ).toBe(true);
    expect(await first.publish(old.id, old.leaseToken, diagnostics)).toBe(
      false,
    );
    expect((await state()).diagnostics).toEqual(newerDiagnostics);
    expect((await state()).published_generation).toBe('2');
    expect(
      (await pool.query('SELECT status FROM lint_jobs WHERE id=$1', [old.id]))
        .rows[0].status,
    ).toBe('superseded');
  });

  it('also fences an obsolete generation on the same spec revision', async () => {
    await first.request(input);
    const old = await claim();
    await first.request({
      ...input,
      requestId: randomUUID(),
      policyId: 'studio-v2',
    });
    expect(await first.publish(old.id, old.leaseToken, diagnostics)).toBe(
      false,
    );
    expect((await state()).diagnostics).toEqual([]);
  });

  it('deduplicates simultaneous requests and rejects reuse with different inputs', async () => {
    const [a, b] = await Promise.all([
      first.request(input),
      second.request(input),
    ]);
    expect(a.id).toBe(b.id);
    expect(a.generation).toBe(1n);
    await expect(
      first.request({ ...input, policyId: 'changed' }),
    ).rejects.toThrow('identity conflict');
    await first.request({ ...input, requestId: randomUUID() });
    expect((await first.request(input)).id).toBe(a.id); // Retry does not rewind current request.
    expect((await state()).requested_generation).toBe('2');
    expect(
      (await pool.query('SELECT count(*) FROM lint_jobs')).rows[0].count,
    ).toBe('2');
  });

  it('serializes distinct concurrent generations without losing either request', async () => {
    const created = await Promise.all([
      first.request(input),
      second.request({ ...input, requestId: randomUUID() }),
    ]);
    expect(created.map((j) => j.generation).sort()).toEqual([1n, 2n]);
    expect((await state()).requested_generation).toBe('2');
    expect((await claim()).generation).toBe(2n);
  });

  it('preserves published diagnostics while new work is queued and running', async () => {
    await first.request(input);
    const old = await claim();
    expect(await first.publish(old.id, old.leaseToken, diagnostics)).toBe(true);
    const before = await state();
    await first.request({ ...input, requestId: randomUUID() });
    expect(await state()).toMatchObject({
      diagnostics: before.diagnostics,
      linted_at: before.linted_at,
      has_errors: true,
      published_generation: '1',
    });
    await claim();
    expect((await state()).diagnostics).toEqual(diagnostics);
  });

  it('rolls back the whole request if an immutable input reference is invalid', async () => {
    await expect(
      first.request({ ...input, rulesetVersionId: randomUUID() }),
    ).rejects.toThrow();
    expect(await state()).toBeUndefined();
    expect(
      (await pool.query('SELECT count(*) FROM lint_jobs')).rows[0].count,
    ).toBe('0');
    expect((await first.request(input)).generation).toBe(1n);
    await expect(
      first.request({ ...input, requestId: randomUUID(), specRevision: 2n }),
    ).rejects.toThrow('not current');
  });

  it('ends expired jobs when their attempt budget is exhausted', async () => {
    await first.request({ ...input, maxAttempts: 1 });
    const job = await claim();
    await expire(job.id);
    expect(await first.recoverExpired()).toBe(1);
    expect(await second.claim('pod-b', input.engineId, 60000)).toBeNull();
    expect(
      (
        await pool.query(
          'SELECT status,lease_token,finished_at FROM lint_jobs WHERE id=$1',
          [job.id],
        )
      ).rows[0],
    ).toMatchObject({
      status: 'failed',
      lease_token: null,
      finished_at: expect.any(Date),
    });
  });

  it('refuses publication when its lease expires while waiting on a PostgreSQL lock', async () => {
    await first.request(input);
    const previous = await claim();
    expect(
      await first.publish(previous.id, previous.leaseToken, diagnostics),
    ).toBe(true);
    await first.request({ ...input, requestId: randomUUID() });
    const job = await first.claim('waiting-pod', input.engineId, 5000);
    if (!job) throw new Error('Expected a claimed job');
    const before = await state();
    const lock = await pool.connect();
    let publication: Promise<boolean> | undefined;
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT id FROM lint_jobs WHERE id=$1 FOR UPDATE', [
        job.id,
      ]);
      const blockerPid = (
        await lock.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
      ).rows[0].pid;
      publication = second.publish(job.id, job.leaseToken, newerDiagnostics);

      // Observe an actual blocked publisher while the lease is still live.
      let waiting = false;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const result = await pool.query<{ waiting: boolean; live: boolean }>(
          `
          SELECT lease_expires_at > clock_timestamp() AS live,
            EXISTS (SELECT 1 FROM pg_stat_activity
              WHERE $1::integer = ANY(pg_blocking_pids(pid))) AS waiting
          FROM lint_jobs WHERE id=$2`,
          [blockerPid, job.id],
        );
        if (result.rows[0].waiting) {
          expect(result.rows[0].live).toBe(true);
          waiting = true;
          break;
        }
        await pool.query('SELECT pg_sleep(0.01)');
      }
      expect(waiting).toBe(true);
      // Let PostgreSQL time expire the lease without modifying the locked row.
      await lock.query(
        `SELECT pg_sleep(
        GREATEST(0, EXTRACT(EPOCH FROM (lease_expires_at - clock_timestamp())))::double precision + 0.05
      ) FROM lint_jobs WHERE id=$1`,
        [job.id],
      );
    } finally {
      await lock.query('ROLLBACK');
      lock.release();
    }
    expect(await publication).toBe(false);
    expect(await state()).toEqual(before);
    expect(
      (
        await pool.query(
          'SELECT status,lease_token,finished_at FROM lint_jobs WHERE id=$1',
          [job.id],
        )
      ).rows[0],
    ).toMatchObject({
      status: 'running',
      lease_token: job.leaseToken,
      finished_at: null,
    });
  });

  it('does not resurrect a lease that expires while renewal waits on a lock', async () => {
    await first.request(input);
    const job = await first.claim('pod', input.engineId, 500);
    if (!job) throw new Error('Expected a claimed job');
    const lock = await pool.connect();
    let renewal: Promise<boolean> | undefined;
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT id FROM lint_jobs WHERE id=$1 FOR UPDATE', [
        job.id,
      ]);
      renewal = second.renew(job.id, job.leaseToken, 60000);
      await lock.query('SELECT pg_sleep(0.6)');
    } finally {
      await lock.query('ROLLBACK');
      lock.release();
    }
    expect(await renewal).toBe(false);
  });

  it('rejects revision N even before a request for N+1 has been created', async () => {
    await first.request(input);
    const old = await claim();
    await pool.query('UPDATE projects SET spec_revision=2 WHERE id=$1', [
      input.projectId,
    ]);
    expect(await first.publish(old.id, old.leaseToken, diagnostics)).toBe(
      false,
    );
    expect((await state()).published_generation).toBe('0');
  });

  it('leaves jobs for other engine versions untouched', async () => {
    await first.request(input);
    expect(await second.claim('new-pod', 'engine-v2', 60000)).toBeNull();
    expect((await claim()).engineId).toBe('engine-v1');
  });

  it('rolls back job completion if publishing the state fails', async () => {
    await first.request(input);
    const job = await claim();
    // Inject a DB write failure, not a mock of the transaction implementation.
    await pool.query(`CREATE FUNCTION fail_lint_publication() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected publication failure'; END; $$`);
    await pool.query(
      'CREATE TRIGGER fail_lint_publication BEFORE UPDATE ON project_lint_state FOR EACH ROW EXECUTE FUNCTION fail_lint_publication()',
    );
    try {
      await expect(
        first.publish(job.id, job.leaseToken, diagnostics),
      ).rejects.toThrow();
      expect(
        (
          await pool.query(
            'SELECT status,lease_token FROM lint_jobs WHERE id=$1',
            [job.id],
          )
        ).rows[0],
      ).toMatchObject({ status: 'running', lease_token: job.leaseToken });
      expect((await state()).published_generation).toBe('0');
    } finally {
      await pool.query(
        'DROP TRIGGER fail_lint_publication ON project_lint_state',
      );
      await pool.query('DROP FUNCTION fail_lint_publication()');
    }
    expect(await first.publish(job.id, job.leaseToken, diagnostics)).toBe(true);
    const published = await state();
    expect(await first.publish(job.id, job.leaseToken, newerDiagnostics)).toBe(
      false,
    );
    expect(await state()).toEqual(published);
  });

  it('uses real foreign keys, checks and immutable input rows', async () => {
    await expect(
      pool.query('UPDATE ruleset_versions SET bundle_hash=$1', [
        'd'.repeat(64),
      ]),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      pool.query('UPDATE project_spec_revisions SET content_hash=$1', [
        'd'.repeat(64),
      ]),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      pool.query('UPDATE projects SET spec_revision=-1'),
    ).rejects.toMatchObject({ code: '23514' });
    await first.request(input);
    await expect(
      pool.query("UPDATE lint_jobs SET status='running'"),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query('UPDATE lint_jobs SET spec_revision=99'),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
