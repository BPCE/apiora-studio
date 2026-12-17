import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

import { ProjectLintDiagnosticsQuerySchema } from '@apiora/contracts';
import { buildLintSummary } from '@apiora/oas-diagnostics';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as pg from 'pg';

import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';

import { LintJobAdapter } from '@infrastructure/database/lint-job.adapter';
import * as schema from '@infrastructure/database/schema';
import {
  LintPublicationChangedError,
  ProjectNotFoundError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import {
  readLintDiagnostics,
  readLintSummary,
} from '@modules/project/spi/adapters/project-lint-read.queries';

const duplicate = {
  code: 'same',
  severity: 'error' as const,
  path: '#/info',
  message: 'Same message',
  line: 12,
  column: 3,
};
const diagnostics = [
  duplicate,
  { ...duplicate },
  { ...duplicate, code: 'apiora-info', severity: 'info' as const },
  { ...duplicate, code: 'warning', severity: 'warn' as const },
  { ...duplicate, code: 'apiora-hint', severity: 'hint' as const },
];

describe('Scoped, immutable lint reads (isolated PostgreSQL)', () => {
  let container: StartedPostgreSqlContainer;
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let queue: LintJobAdapter;
  let workspaceId: string;
  let projectId: string;
  let versionId: string;
  let publicationId: string;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start();
    pool = new pg.Pool({ connectionString: container.getConnectionUri() });
    db = drizzle(pool, { schema });
    await migrate(db, {
      migrationsFolder: resolve(__dirname, '../../drizzle'),
    });
    queue = new LintJobAdapter(db);
  });

  afterAll(async () => {
    await pool?.end();
    await container?.stop();
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE workspaces, rulesets CASCADE');
    workspaceId = randomUUID();
    projectId = randomUUID();
    versionId = randomUUID();
    const rulesetId = randomUUID();
    await pool.query(
      "INSERT INTO workspaces(id,name,slug,email,password_hash) VALUES($1,'Test','test','test@example.test','unused')",
      [workspaceId],
    );
    await pool.query(
      "INSERT INTO rulesets(id,name,slug,storage_key) VALUES($1,'Test','test','unused')",
      [rulesetId],
    );
    await pool.query(
      'INSERT INTO ruleset_versions(id,ruleset_id,bundle_hash) VALUES($1,$2,$3)',
      [versionId, rulesetId, 'a'.repeat(64)],
    );
    await pool.query(
      'INSERT INTO ruleset_active_versions(ruleset_id,version_id) VALUES($1,$2)',
      [rulesetId, versionId],
    );
    await pool.query(
      "INSERT INTO projects(id,workspace_id,title,slug,spec_revision,active_ruleset_id) VALUES($1,$2,'Test','test',1,$3)",
      [projectId, workspaceId, rulesetId],
    );
    await pool.query(
      'INSERT INTO project_spec_revisions(project_id,revision,content_hash) VALUES($1,1,$2)',
      [projectId, 'b'.repeat(64)],
    );
    const job = await queue.request({
      projectId,
      requestId: randomUUID(),
      specRevision: 1n,
      rulesetVersionId: versionId,
      engineId: 'read-test',
      policyId: 'studio-v1',
    });
    const claimed = await queue.claim('test', 'read-test', 30000);
    if (!claimed) throw new Error('Missing job');
    await queue.finishPrimary(claimed, {
      quality: 'complete',
      raw: diagnostics,
      studio: diagnostics,
    });
    publicationId = job.id;
  });

  it('returns global counts and identity without any diagnostic payload', async () => {
    const summary = await readLintSummary(db, workspaceId, projectId);
    expect(summary.body).toMatchObject({
      status: 'succeeded',
      quality: 'complete',
      publicationId,
      specRevision: '1',
      total: 5,
      summary: buildLintSummary(diagnostics),
    });
    expect(summary.body).not.toHaveProperty('diagnostics');
    expect(JSON.stringify(summary.body)).not.toContain('Same message');
    expect(
      (await readLintSummary(db, workspaceId, projectId, summary.etag))
        .notModified,
    ).toBe(true);
  });

  it('paginates by stable severity/ordinal, preserving duplicates, messages and positions', async () => {
    const first = await readLintDiagnostics(db, workspaceId, projectId, {
      publicationId,
      limit: 2,
    });
    expect(first.items.map((item) => item.ordinal)).toEqual([3, 5]);
    const second = await readLintDiagnostics(db, workspaceId, projectId, {
      publicationId,
      limit: 2,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.items).toEqual([
      { ...duplicate, ordinal: 1 },
      { ...duplicate, ordinal: 2 },
    ]);
    const third = await readLintDiagnostics(db, workspaceId, projectId, {
      publicationId,
      limit: 2,
      cursor: second.nextCursor ?? undefined,
    });
    expect(third.items.map((item) => item.ordinal)).toEqual([4]);
    expect(third.nextCursor).toBeNull();
  });

  it('filters info and hints together without changing global counts', async () => {
    for (const [severity, ordinals] of [
      ['info', [3, 5]],
      ['error', [1, 2]],
      ['warn', [4]],
    ] as const) {
      const page = await readLintDiagnostics(db, workspaceId, projectId, {
        publicationId,
        limit: 20,
        severity,
      });
      expect(page.items.map((item) => item.ordinal)).toEqual(ordinals);
    }
    expect(
      (await readLintSummary(db, workspaceId, projectId)).body?.total,
    ).toBe(5);
  });

  it('rejects cursors reused for a different filter or publication', async () => {
    const first = await readLintDiagnostics(db, workspaceId, projectId, {
      publicationId,
      limit: 1,
    });
    await expect(
      readLintDiagnostics(db, workspaceId, projectId, {
        publicationId,
        limit: 20,
        severity: 'error',
        cursor: first.nextCursor ?? undefined,
      }),
    ).rejects.toBeInstanceOf(ProjectValidationError);
  });

  it('rejects the previous publication as soon as a new generation is queued', async () => {
    const previous = await readLintSummary(db, workspaceId, projectId);
    const first = await readLintDiagnostics(db, workspaceId, projectId, {
      publicationId,
      limit: 1,
    });
    expect(first.nextCursor).not.toBeNull();
    const next = await queue.request({
      projectId,
      requestId: randomUUID(),
      specRevision: 1n,
      rulesetVersionId: versionId,
      engineId: 'read-test',
      policyId: 'studio-v1',
    });
    const pending = await readLintSummary(
      db,
      workspaceId,
      projectId,
      previous.etag,
    );
    expect(pending.notModified).toBe(false);
    expect(pending.body).toMatchObject({
      status: 'queued',
      publicationId: null,
      total: 0,
    });
    await expect(
      readLintDiagnostics(db, workspaceId, projectId, {
        publicationId,
        limit: 20,
      }),
    ).rejects.toBeInstanceOf(LintPublicationChangedError);
    const claimed = await queue.claim('next', 'read-test', 30000);
    if (!claimed) throw new Error('Missing claim');
    await queue.finishPrimary(claimed, {
      quality: 'complete',
      raw: [],
      studio: [],
    });
    await expect(
      readLintDiagnostics(db, workspaceId, projectId, {
        publicationId,
        limit: 20,
      }),
    ).rejects.toBeInstanceOf(LintPublicationChangedError);
    expect(
      (
        await readLintDiagnostics(db, workspaceId, projectId, {
          publicationId: next.id,
          limit: 20,
        })
      ).items,
    ).toEqual([]);
  });

  it('never reads another workspace or another project publication', async () => {
    await expect(
      readLintSummary(db, randomUUID(), projectId),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
    await expect(
      readLintDiagnostics(db, randomUUID(), projectId, {
        publicationId,
        limit: 20,
      }),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
    await expect(
      readLintDiagnostics(db, workspaceId, projectId, {
        publicationId: randomUUID(),
        limit: 20,
      }),
    ).rejects.toBeInstanceOf(LintPublicationChangedError);
  });

  it('cannot use a publication belonging to a different project in the same workspace', async () => {
    const otherProject = randomUUID();
    await pool.query(
      `INSERT INTO projects(id,workspace_id,title,slug,spec_revision,active_ruleset_id)
      SELECT $1,workspace_id,'Other','other',1,active_ruleset_id FROM projects WHERE id=$2`,
      [otherProject, projectId],
    );
    await pool.query(
      'INSERT INTO project_spec_revisions(project_id,revision,content_hash) VALUES($1,1,$2)',
      [otherProject, 'c'.repeat(64)],
    );
    const job = await queue.request({
      projectId: otherProject,
      requestId: randomUUID(),
      specRevision: 1n,
      rulesetVersionId: versionId,
      engineId: 'read-test',
      policyId: 'studio-v1',
    });
    const claimed = await queue.claim('other', 'read-test', 30000);
    if (!claimed) throw new Error('Missing claim');
    await queue.finishPrimary(claimed, {
      quality: 'complete',
      raw: diagnostics,
      studio: diagnostics,
    });
    await expect(
      readLintDiagnostics(db, workspaceId, projectId, {
        publicationId: job.id,
        limit: 20,
      }),
    ).rejects.toBeInstanceOf(LintPublicationChangedError);
  });

  it('refuses a publication after the effective ruleset version changes', async () => {
    await pool.query('DELETE FROM ruleset_active_versions');
    await expect(
      readLintDiagnostics(db, workspaceId, projectId, {
        publicationId,
        limit: 20,
      }),
    ).rejects.toBeInstanceOf(LintPublicationChangedError);
  });

  it('keeps published JSONB when the next job is failed or degraded', async () => {
    await queue.request({
      projectId,
      requestId: randomUUID(),
      specRevision: 1n,
      rulesetVersionId: versionId,
      engineId: 'read-test',
      policyId: 'studio-v1',
    });
    const claimed = await queue.claim('next', 'read-test', 30000);
    if (!claimed) throw new Error('Missing claim');
    await queue.finishPrimary(claimed, {
      quality: 'degraded',
      raw: [],
      studio: [],
    });
    expect(
      (await readLintSummary(db, workspaceId, projectId)).body,
    ).toMatchObject({ status: 'degraded', publicationId: null, total: 0 });
    const row = (
      await pool.query(
        'SELECT diagnostics FROM project_lint_state WHERE project_id=$1',
        [projectId],
      )
    ).rows[0];
    expect(row.diagnostics).toEqual(diagnostics);
  });

  it('bounds query sizes and validates publication identity', () => {
    expect(
      ProjectLintDiagnosticsQuerySchema.parse({ publicationId }).limit,
    ).toBe(20);
    for (const limit of [0, 101, -1, 1.2])
      expect(
        ProjectLintDiagnosticsQuerySchema.safeParse({ publicationId, limit })
          .success,
      ).toBe(false);
    expect(
      ProjectLintDiagnosticsQuerySchema.safeParse({ publicationId: 'invalid' })
        .success,
    ).toBe(false);
  });
});
