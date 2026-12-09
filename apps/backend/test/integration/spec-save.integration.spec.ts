/* eslint-disable max-lines -- Keep autosave HTTP contract scenarios on the same isolated PostgreSQL/S3 setup. */
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { mock } from 'jest-mock-extended';
import * as pg from 'pg';
import request from 'supertest';
import { GenericContainer, Wait } from 'testcontainers';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { StoragePort } from '@shared/ports/storage.port';
import type { NextFunction, Request, Response } from 'express';
import type { StartedTestContainer } from 'testcontainers';

import { ZodValidationPipe } from '@common/pipes/zod-validation.pipe';
import * as connection from '@infrastructure/database/drizzle.client';
import { LintJobAdapter } from '@infrastructure/database/lint-job.adapter';
import { RulesetVersionAdapter } from '@infrastructure/database/ruleset-version.adapter';
import * as schema from '@infrastructure/database/schema';
import { SpecRevisionAdapter } from '@infrastructure/database/spec-revision.adapter';
import { S3RulesetBundleAdapter } from '@infrastructure/storage/s3-ruleset-bundle.adapter';
import { S3SpecSnapshotAdapter } from '@infrastructure/storage/s3-spec-snapshot.adapter';
import { ProjectController } from '@modules/project/api/controllers/project.controller';
import {
  SpecRevisionConflictError,
  SpecSaveIdentityConflictError,
  SpecSavePreconditionRequiredError,
} from '@modules/project/domain/ports/spec-revision.port';
import { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';
import { CreateProjectUseCase } from '@modules/project/domain/use-cases/create-project.use-case';
import { DeleteProjectUseCase } from '@modules/project/domain/use-cases/delete-project.use-case';
import { GetProjectUseCase } from '@modules/project/domain/use-cases/get-project.use-case';
import { GetProjectLintUseCase } from '@modules/project/domain/use-cases/get-project-lint.use-case';
import { GetProjectLintDiagnosticsUseCase } from '@modules/project/domain/use-cases/get-project-lint-diagnostics.use-case';
import { GetProjectSpecUseCase } from '@modules/project/domain/use-cases/get-project-spec.use-case';
import { ImportProjectUseCase } from '@modules/project/domain/use-cases/import-project.use-case';
import { ListProjectsUseCase } from '@modules/project/domain/use-cases/list-projects.use-case';
import { SaveProjectSpecUseCase } from '@modules/project/domain/use-cases/save-project-spec.use-case';
import { UpdateProjectUseCase } from '@modules/project/domain/use-cases/update-project.use-case';
import { ProjectLintAdapter } from '@modules/project/spi/adapters/project-lint.adapter';
import { ProjectDomainMapper } from '@modules/project/spi/mappers/project-domain.mapper';
import { RulesetCatalogueService } from '@modules/ruleset/domain/services/ruleset-catalogue.service';

import type { SaveProjectSpecModel } from '@modules/project/domain/models/save-project-spec.model';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';
import type { ProjectLintSchedulerService } from '../support/legacy/project-lint-scheduler.service';

const yaml =
  'openapi: 3.0.3\ninfo: {title: Saved, version: 1.0.0}\npaths: {}\n';

describe('Revision-aware autosave (real isolated PostgreSQL and S3)', () => {
  let postgres: StartedTestContainer | undefined;
  let s3: StartedTestContainer | undefined;
  let pool: pg.Pool;
  let client: S3Client;
  let adapter: SpecRevisionAdapter;
  let snapshots: S3SpecSnapshotAdapter;
  let service: ProjectSpecRevisionService;
  let save: SaveProjectSpecUseCase;
  let get: GetProjectSpecUseCase;
  let projectPort: ReturnType<typeof mock<ProjectPort>>;
  let input: SaveProjectSpecModel;
  let rulesetVersionId: string;
  const storage = mock<StoragePort>();
  const lint = mock<ProjectLintPort>();
  const scheduler = mock<ProjectLintSchedulerService>();

  beforeAll(async () => {
    const startedPostgres = await new PostgreSqlContainer(
      'postgres:16-alpine',
    ).start();
    postgres = startedPostgres;
    pool = new pg.Pool({
      connectionString: startedPostgres.getConnectionUri(),
      max: 8,
    });
    const db = drizzle(pool, { schema });
    await migrate(db, {
      migrationsFolder: resolve(__dirname, '../../drizzle'),
    });
    s3 = await new GenericContainer('localstack/localstack:4.4.0')
      .withEnvironment({ SERVICES: 's3' })
      .withExposedPorts(4566)
      .withWaitStrategy(Wait.forLogMessage('Ready.'))
      .start();
    client = new S3Client({
      endpoint: `http://${s3.getHost()}:${s3.getMappedPort(4566)}`,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
      maxAttempts: 1,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
    await client.send(new CreateBucketCommand({ Bucket: 'autosave-test' }));
    snapshots = new S3SpecSnapshotAdapter(client, 'autosave-test');
    adapter = new SpecRevisionAdapter(db, 'spectral-legacy-v1');
  });

  afterAll(async () => {
    client?.destroy();
    if (pool) await pool.end();
    await s3?.stop();
    await postgres?.stop();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    await pool.query('TRUNCATE workspaces,rulesets CASCADE');
    const workspaceId = randomUUID();
    const projectId = randomUUID();
    const rulesetId = randomUUID();
    rulesetVersionId = randomUUID();
    await pool.query(
      "INSERT INTO workspaces (id,name,slug,email,password_hash) VALUES ($1,'Test','test','test@example.test','unused')",
      [workspaceId],
    );
    await pool.query(
      "INSERT INTO projects (id,workspace_id,title,slug) VALUES ($1,$2,'Before','before')",
      [projectId, workspaceId],
    );
    await pool.query(
      "INSERT INTO rulesets (id,name,slug,storage_key,is_platform_default) VALUES ($1,'Rules','rules','unused',true)",
      [rulesetId],
    );
    await pool.query(
      'INSERT INTO ruleset_versions (id,ruleset_id,bundle_hash) VALUES ($1,$2,$3)',
      [rulesetVersionId, rulesetId, 'a'.repeat(64)],
    );
    await pool.query(
      'INSERT INTO project_lint_state (project_id,linted_at,has_errors,diagnostics) VALUES ($1,now(),true,$2)',
      [
        projectId,
        JSON.stringify([
          { code: 'old', message: 'Preserved', severity: 'error', path: '#' },
        ]),
      ],
    );
    projectPort = mock<ProjectPort>();
    projectPort.findById.mockImplementation(async (workspace, id) => {
      const [row] = await drizzle(pool, { schema })
        .select()
        .from(schema.projectsTable)
        .where(
          and(
            eq(schema.projectsTable.workspaceId, workspace),
            eq(schema.projectsTable.id, id),
          ),
        );
      return row ? ProjectDomainMapper.toModel(row) : null;
    });
    service = new ProjectSpecRevisionService(adapter, snapshots, {
      ...mock<AppConfigPort>(),
      s3ProjectIds: [projectId],
      lintRulesetVersionId: rulesetVersionId,
    });
    save = new SaveProjectSpecUseCase(projectPort, service);
    get = new GetProjectSpecUseCase(projectPort, storage, service);
    input = {
      workspaceId,
      projectId,
      content: yaml,
      expectedRevision: 0n,
      saveRequestId: randomUUID(),
    };
  });

  const count = async (table: 'lint_jobs' | 'project_spec_revisions') =>
    Number((await pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count);
  const state = async () =>
    (
      await pool.query('SELECT * FROM project_lint_state WHERE project_id=$1', [
        input.projectId,
      ])
    ).rows[0] as Record<string, unknown>;

  it('commits the verified snapshot, metadata, revision and job together, preserving previous diagnostics', async () => {
    const result = await save.execute(input);
    expect(result).toMatchObject({
      content: yaml,
      specRevision: '1',
      lintGeneration: '1',
    });
    expect(
      (await get.execute(input.workspaceId, input.projectId)).content,
    ).toBe(yaml);
    const current = await adapter.current(input.workspaceId, input.projectId);
    expect(await snapshots.read(current!.reference)).toBe(yaml);
    expect(
      (
        await pool.query(
          'SELECT title,spec_revision FROM projects WHERE id=$1',
          [input.projectId],
        )
      ).rows[0],
    ).toEqual({ title: 'Saved', spec_revision: '1' });
    expect(await count('lint_jobs')).toBe(1);
    expect(await state()).toMatchObject({
      diagnostics: [
        { code: 'old', message: 'Preserved', severity: 'error', path: '#' },
      ],
      requested_generation: '1',
    });
    expect(storage.writeText.mock.calls).toHaveLength(0);
    expect(lint.markPending.mock.calls).toHaveLength(0);
    expect(scheduler.schedule.mock.calls).toHaveLength(0);
  });

  it('applies prepared metadata to the locked project even when metadata changes during upload', async () => {
    await pool.query(
      "UPDATE projects SET title='Saved',slug='saved',description='' WHERE id=$1",
      [input.projectId],
    );
    const put = snapshots.put.bind(snapshots);
    const upload = jest
      .spyOn(snapshots, 'put')
      .mockImplementationOnce(async (...args) => {
        const reference = await put(...args);
        await pool.query(
          "UPDATE projects SET title='Changed',slug='changed',description='Changed during upload' WHERE id=$1",
          [input.projectId],
        );
        return reference;
      });
    try {
      await save.execute(input);
      expect(
        (
          await pool.query(
            'SELECT title,slug,description,spec_revision FROM projects WHERE id=$1',
            [input.projectId],
          )
        ).rows[0],
      ).toEqual({
        title: 'Saved',
        slug: 'saved',
        description: '',
        spec_revision: '1',
      });
      expect(await count('lint_jobs')).toBe(1);
      expect(await count('project_spec_revisions')).toBe(1);
    } finally {
      upload.mockRestore();
    }
  });

  it('accepts only one of two concurrent saves from the same revision', async () => {
    const results = await Promise.allSettled([
      save.execute(input),
      save.execute({
        ...input,
        saveRequestId: randomUUID(),
        content: yaml.replace('Saved', 'Other'),
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      (results.find((r) => r.status === 'rejected') as PromiseRejectedResult)
        .reason,
    ).toBeInstanceOf(SpecRevisionConflictError);
    expect(await count('lint_jobs')).toBe(1);
    expect(await count('project_spec_revisions')).toBe(1);
  });

  it('deduplicates simultaneous retries and replays the original acknowledgement after a later revision', async () => {
    const results = await Promise.all([
      save.execute(input),
      save.execute(input),
    ]);
    expect(results[0]).toEqual(results[1]);
    await save.execute({
      ...input,
      expectedRevision: 1n,
      saveRequestId: randomUUID(),
      content: yaml.replace('Saved', 'Newer'),
    });
    expect(await save.execute(input)).toEqual(results[0]);
    expect(await count('lint_jobs')).toBe(2);
    expect(
      (await get.execute(input.workspaceId, input.projectId)).content,
    ).toContain('Newer');
  });

  it('rejects reuse of an identity with different content or a different expected revision', async () => {
    await save.execute(input);
    await expect(
      save.execute({ ...input, content: yaml + '# changed\n' }),
    ).rejects.toBeInstanceOf(SpecSaveIdentityConflictError);
    await expect(
      save.execute({ ...input, expectedRevision: 1n }),
    ).rejects.toBeInstanceOf(SpecSaveIdentityConflictError);
    expect(await count('lint_jobs')).toBe(1);
  });

  it('requires both preconditions and never creates a job on S3 failure', async () => {
    await expect(
      save.execute({ ...input, expectedRevision: undefined }),
    ).rejects.toBeInstanceOf(SpecSavePreconditionRequiredError);
    await expect(
      save.execute({ ...input, saveRequestId: undefined }),
    ).rejects.toBeInstanceOf(SpecSavePreconditionRequiredError);
    const put = jest
      .spyOn(snapshots, 'put')
      .mockRejectedValueOnce(new Error('S3 unavailable'));
    await expect(save.execute(input)).rejects.toThrow('S3 unavailable');
    put.mockRestore();
    expect(await count('lint_jobs')).toBe(0);
    expect(await count('project_spec_revisions')).toBe(0);
    expect(
      (
        await pool.query(
          'SELECT title,spec_revision FROM projects WHERE id=$1',
          [input.projectId],
        )
      ).rows[0],
    ).toEqual({ title: 'Before', spec_revision: '0' });
  });

  it('rolls back revision and metadata on SQL failure and reuses the already uploaded snapshot on retry', async () => {
    await pool.query(
      `CREATE FUNCTION fail_lint_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected SQL failure'; END $$; CREATE TRIGGER fail_lint_insert BEFORE INSERT ON lint_jobs FOR EACH ROW EXECUTE FUNCTION fail_lint_insert()`,
    );
    try {
      await expect(save.execute(input)).rejects.toThrow();
      expect(await count('project_spec_revisions')).toBe(0);
      expect(
        (
          await pool.query(
            'SELECT title,spec_revision FROM projects WHERE id=$1',
            [input.projectId],
          )
        ).rows[0],
      ).toEqual({ title: 'Before', spec_revision: '0' });
    } finally {
      await pool.query(
        'DROP TRIGGER fail_lint_insert ON lint_jobs; DROP FUNCTION fail_lint_insert()',
      );
    }
    expect((await save.execute(input)).specRevision).toBe('1');
    expect(await count('lint_jobs')).toBe(1);
  });

  it('replays a committed save without touching S3 after a lost acknowledgement', async () => {
    const result = await save.execute(input);
    const put = jest
      .spyOn(snapshots, 'put')
      .mockRejectedValue(new Error('offline'));
    try {
      expect(await save.execute(input)).toEqual(result);
      expect(put).not.toHaveBeenCalled();
    } finally {
      put.mockRestore();
    }
  });

  it('fences legacy diagnostic publication by revision and generation', async () => {
    await save.execute(input);
    const first = (await adapter.current(input.workspaceId, input.projectId))!;
    await save.execute({
      ...input,
      expectedRevision: 1n,
      saveRequestId: randomUUID(),
      content: yaml + '# new\n',
    });
    expect(
      await adapter.publishLegacy(
        {
          projectId: input.projectId,
          lintedAt: new Date(),
          hasErrors: false,
          diagnostics: [],
          rulesetId: null,
        },
        first.revision,
        first.generation,
      ),
    ).toBe(false);
    expect(await state()).toMatchObject({
      diagnostics: [
        { code: 'old', message: 'Preserved', severity: 'error', path: '#' },
      ],
    });
  });

  it('publishes a legacy generation once and explicitly closes its unexecuted durable job', async () => {
    await save.execute(input);
    const current = (await adapter.current(
      input.workspaceId,
      input.projectId,
    ))!;
    const legacy = {
      projectId: input.projectId,
      lintedAt: new Date(),
      hasErrors: false,
      diagnostics: [],
      rulesetId: null,
    };
    expect(
      await adapter.publishLegacy(legacy, current.revision, current.generation),
    ).toBe(true);
    expect(
      await adapter.publishLegacy(
        { ...legacy, hasErrors: true },
        current.revision,
        current.generation,
      ),
    ).toBe(false);
    const published = await state();
    const job = (
      await pool.query('SELECT * FROM lint_jobs WHERE id=$1', [
        published.requested_job_id,
      ])
    ).rows[0] as Record<string, unknown>;
    expect(published).toMatchObject({
      has_errors: false,
      published_generation: '1',
      published_job_id: job.id,
      published_spec_revision: '1',
      published_engine_id: 'spectral-legacy-v1',
      published_policy_id: 'studio-v1',
      published_ruleset_version_id: null,
    });
    expect(job).toMatchObject({
      status: 'superseded',
      attempt_count: 0,
      lease_token: null,
    });
    expect(job.finished_at).toBeInstanceOf(Date);
  });

  it('accepts only one concurrent legacy publisher for a generation', async () => {
    await save.execute(input);
    const current = (await adapter.current(
      input.workspaceId,
      input.projectId,
    ))!;
    const legacy = {
      projectId: input.projectId,
      lintedAt: new Date(),
      hasErrors: false,
      diagnostics: [],
      rulesetId: null,
    };
    const accepted = await Promise.all([
      adapter.publishLegacy(legacy, current.revision, current.generation),
      adapter.publishLegacy(
        { ...legacy, hasErrors: true },
        current.revision,
        current.generation,
      ),
    ]);
    expect(accepted.filter(Boolean)).toHaveLength(1);
    expect((await state()).has_errors).toBe(accepted[1]);
  });

  it('rolls back legacy job closure if diagnostic publication fails', async () => {
    await save.execute(input);
    const current = (await adapter.current(
      input.workspaceId,
      input.projectId,
    ))!;
    const before = await state();
    await pool.query(`CREATE FUNCTION fail_legacy_publication() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected legacy publication failure'; END $$;
      CREATE TRIGGER fail_legacy_publication BEFORE UPDATE ON project_lint_state FOR EACH ROW EXECUTE FUNCTION fail_legacy_publication()`);
    try {
      await expect(
        adapter.publishLegacy(
          {
            projectId: input.projectId,
            lintedAt: new Date(),
            hasErrors: false,
            diagnostics: [],
            rulesetId: null,
          },
          current.revision,
          current.generation,
        ),
      ).rejects.toThrow();
      expect(await state()).toEqual(before);
      expect(
        (
          await pool.query(
            'SELECT status,finished_at FROM lint_jobs WHERE id=$1',
            [before.requested_job_id],
          )
        ).rows[0],
      ).toEqual({ status: 'queued', finished_at: null });
    } finally {
      await pool.query(
        'DROP TRIGGER fail_legacy_publication ON project_lint_state; DROP FUNCTION fail_legacy_publication()',
      );
    }
  });

  it('rejects old schedulers once a v2 job is requested, running or published, including subsequent saves', async () => {
    await save.execute(input);
    const original = (await adapter.current(
      input.workspaceId,
      input.projectId,
    ))!;
    expect(
      await adapter.publishLegacy(
        {
          projectId: input.projectId,
          lintedAt: new Date(),
          hasErrors: false,
          diagnostics: [],
          rulesetId: null,
        },
        original.revision,
        original.generation,
      ),
    ).toBe(true);
    const queue = new LintJobAdapter(drizzle(pool, { schema }));
    let v2 = await queue.request({
      projectId: input.projectId,
      requestId: randomUUID(),
      specRevision: original.revision,
      rulesetVersionId,
      engineId: 'spectral-v2-test',
      policyId: 'studio-v2-test',
    });
    const legacy = {
      projectId: input.projectId,
      lintedAt: new Date(),
      hasErrors: true,
      diagnostics: [],
      rulesetId: null,
    };
    expect(
      await adapter.publishLegacy(
        legacy,
        original.revision,
        original.generation,
      ),
    ).toBe(false);
    expect(
      await adapter.publishLegacy(legacy, original.revision, v2.generation),
    ).toBe(false);
    const staleProducer = await queue.request({
      projectId: input.projectId,
      requestId: randomUUID(),
      specRevision: original.revision,
      rulesetVersionId,
      engineId: 'spectral-legacy-v1',
      policyId: 'studio-v1',
    });
    expect(
      await adapter.publishLegacy(
        legacy,
        original.revision,
        staleProducer.generation,
      ),
    ).toBe(false);
    v2 = await queue.request({
      projectId: input.projectId,
      requestId: randomUUID(),
      specRevision: original.revision,
      rulesetVersionId,
      engineId: 'spectral-v2-test',
      policyId: 'studio-v2-test',
    });
    const claimed = (await queue.claim('v2-pod', 'spectral-v2-test', 60000))!;
    expect(
      await adapter.publishLegacy(legacy, original.revision, v2.generation),
    ).toBe(false);
    expect(await queue.publish(v2.id, claimed.leaseToken, [])).toBe(true);
    const published = await state();
    expect(published).toMatchObject({
      published_job_id: v2.id,
      published_engine_id: 'spectral-v2-test',
      published_ruleset_version_id: rulesetVersionId,
    });
    expect(
      await adapter.publishLegacy(legacy, original.revision, v2.generation),
    ).toBe(false);
    // Even an old producer creating another legacy generation must not re-enable its scheduler.
    await save.execute({
      ...input,
      expectedRevision: 1n,
      saveRequestId: randomUUID(),
      content: yaml + '# later\n',
    });
    const latest = (await adapter.current(input.workspaceId, input.projectId))!;
    expect(
      await adapter.publishLegacy(legacy, latest.revision, latest.generation),
    ).toBe(false);
    const afterSave = await state();
    const getDb = jest
      .spyOn(connection, 'getDb')
      .mockReturnValue(drizzle(pool, { schema }));
    try {
      const oldScheduler = new ProjectLintAdapter();
      await oldScheduler.upsert(legacy);
      await oldScheduler.markPending(input.projectId);
    } finally {
      getDb.mockRestore();
    }
    expect(await state()).toEqual(afterSave);
    expect(afterSave).toMatchObject({
      published_job_id: v2.id,
      diagnostics: [],
      has_errors: false,
    });
  });

  async function httpApp() {
    storage.exists.mockResolvedValue(true);
    storage.readText.mockResolvedValue(yaml);
    const module = await Test.createTestingModule({
      controllers: [ProjectController],
      providers: [
        { provide: SaveProjectSpecUseCase, useValue: save },
        { provide: GetProjectSpecUseCase, useValue: get },
        ...[
          CreateProjectUseCase,
          DeleteProjectUseCase,
          GetProjectUseCase,
          GetProjectLintUseCase,
          GetProjectLintDiagnosticsUseCase,
          ImportProjectUseCase,
          ListProjectsUseCase,
          UpdateProjectUseCase,
        ].map((useCase) => ({ provide: useCase, useValue: {} })),
      ],
    }).compile();
    const app = module.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI });
    app.useGlobalPipes(new ZodValidationPipe());
    app.use(
      (
        req: Request & { jwt?: unknown },
        _res: Response,
        next: NextFunction,
      ) => {
        req.jwt = { sub: input.workspaceId, role: 'workspace' };
        next();
      },
    );
    await app.init();
    return app;
  }

  it('enforces the real HTTP contract: ETag, 428, idempotent 200 and stale 412', async () => {
    const app = await httpApp();
    try {
      const url = `/v1/projects/${input.projectId}/spec`;
      const initial = await request(app.getHttpServer()).get(url).expect(200);
      const etag = initial.headers.etag;
      expect(initial.body).toMatchObject({ specRevision: '0', etag });
      await request(app.getHttpServer())
        .put(url)
        .send({ content: yaml })
        .expect(428);
      const body = { content: yaml, saveRequestId: input.saveRequestId };
      const saved = await request(app.getHttpServer())
        .put(url)
        .set('If-Match', etag)
        .send(body)
        .expect(200);
      expect(saved.body.specRevision).toBe('1');
      expect(saved.headers.etag).toBe(saved.body.etag);
      const replay = await request(app.getHttpServer())
        .put(url)
        .set('If-Match', etag)
        .send(body)
        .expect(200);
      expect(replay.body).toEqual(saved.body);
      await request(app.getHttpServer())
        .put(url)
        .set('If-Match', etag)
        .send({ content: yaml, saveRequestId: randomUUID() })
        .expect(412);
      const latest = await request(app.getHttpServer()).get(url).expect(200);
      expect(latest.body).toMatchObject({ content: yaml, specRevision: '1' });
    } finally {
      await app.close();
    }
  });

  it('distinguishes ruleset, save identity and business collisions while saving unchanged info.version over HTTP', async () => {
    const [r] = await pool
      .query('SELECT ruleset_id FROM ruleset_versions WHERE id=$1', [
        rulesetVersionId,
      ])
      .then((result) => result.rows);
    // Reproduce a freshly migrated local catalogue: mutable rules exist, no promoted immutable version.
    service = new ProjectSpecRevisionService(
      adapter,
      snapshots,
      mock<AppConfigPort>({ lintRulesetVersionId: undefined }),
    );
    save = new SaveProjectSpecUseCase(projectPort, service);
    get = new GetProjectSpecUseCase(projectPort, storage, service);
    const app = await httpApp();
    const url = `/v1/projects/${input.projectId}/spec`;
    try {
      let etag = (await request(app.getHttpServer()).get(url).expect(200))
        .headers.etag;
      const missing = await request(app.getHttpServer())
        .put(url)
        .set('If-Match', etag)
        .send({ content: yaml, saveRequestId: randomUUID() })
        .expect(409);
      expect(missing.body.code).toBe('RULESET_VERSION_UNAVAILABLE');
      expect(await count('project_spec_revisions')).toBe(0);
      const db = drizzle(pool, { schema });
      const versions = new RulesetVersionAdapter(db, 'spectral-legacy-v1');
      const bundles = new S3RulesetBundleAdapter(client, 'autosave-test');
      const catalogue = new RulesetCatalogueService(
        mock<RulesetPort>(),
        versions,
        bundles,
        mock<AppConfigPort>(),
        mock<StoragePort>(),
      );
      const root = resolve(__dirname, '../../../../packages/oas-spectral');
      const candidate = await catalogue.synchronizeDirectory(
        r.ruleset_id,
        root,
        'fixtures/business-bpce/ruleset.yaml',
      );
      expect(
        (
          await catalogue.synchronizeDirectory(
            r.ruleset_id,
            root,
            'fixtures/business-bpce/ruleset.yaml',
          )
        ).id,
      ).toBe(candidate.id);
      await bundles.read(candidate);
      await catalogue.promote(r.ruleset_id, candidate.id);
      const requestId = randomUUID();
      const first = await request(app.getHttpServer())
        .put(url)
        .set('If-Match', etag)
        .send({ content: yaml, saveRequestId: requestId })
        .expect(200);
      const replay = await request(app.getHttpServer())
        .put(url)
        .set('If-Match', etag)
        .send({ content: yaml, saveRequestId: requestId })
        .expect(200);
      expect(replay.body).toEqual(first.body);
      const conflict = await request(app.getHttpServer())
        .put(url)
        .set('If-Match', etag)
        .send({
          content: yaml.replace('Saved', 'Other'),
          saveRequestId: requestId,
        })
        .expect(409);
      expect(conflict.body.code).toBe('SPEC_SAVE_IDENTITY_CONFLICT');
      etag = first.headers.etag;
      let content = yaml;
      for (const next of [
        yaml.replace('Saved', 'Renamed'),
        yaml.replace(
          'Saved, version: 1.0.0',
          'Renamed, version: 1.0.0, description: Changed description',
        ),
        yaml
          .replace(
            'Saved, version: 1.0.0',
            'Renamed, version: 1.0.0, description: Changed description',
          )
          .replace(
            'paths: {}',
            "paths: {/orders: {get: {responses: {'200': {description: OK}}}}}",
          ),
      ]) {
        const result = await request(app.getHttpServer())
          .put(url)
          .set('If-Match', etag)
          .send({ content: next, saveRequestId: randomUUID() })
          .expect(200);
        etag = result.headers.etag;
        content = next;
      }
      const latest = await request(app.getHttpServer()).get(url).expect(200);
      expect(latest.body).toMatchObject({ content, specRevision: '4' });
      expect(
        (
          await pool.query(
            'SELECT document_version,title,description FROM projects WHERE id=$1',
            [input.projectId],
          )
        ).rows[0],
      ).toEqual({
        document_version: '1.0.0',
        title: 'Renamed',
        description: 'Changed description',
      });
      expect(
        (
          await pool.query(
            'SELECT ruleset_version_id FROM lint_jobs ORDER BY generation',
          )
        ).rows,
      ).toEqual(
        Array.from({ length: 4 }, () => ({ ruleset_version_id: candidate.id })),
      );
      await pool.query(
        "INSERT INTO projects(id,workspace_id,title,slug,spec_version,document_version) VALUES ($1,$2,'Renamed','renamed','3.0.3','2.0.0')",
        [randomUUID(), input.workspaceId],
      );
      const collision = await request(app.getHttpServer())
        .put(url)
        .set('If-Match', etag)
        .send({
          content: content.replace('version: 1.0.0', 'version: 2.0.0'),
          saveRequestId: randomUUID(),
        })
        .expect(409);
      expect(collision.body.code).toBe('PROJECT_IDENTITY_CONFLICT');
      expect(
        (await request(app.getHttpServer()).get(url).expect(200)).body,
      ).toMatchObject({ content, specRevision: '4' });
      expect(await count('lint_jobs')).toBe(4);
    } finally {
      await app.close();
    }
  });

  it('routes title updates and replacements through the same immutable save protocol', async () => {
    await save.execute(input);
    const update = new UpdateProjectUseCase(
      projectPort,
      storage,
      mock<RulesetPort>(),
      service,
    );
    await update.execute({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      title: 'Renamed',
    });
    expect(
      (await get.execute(input.workspaceId, input.projectId)).content,
    ).toContain('Renamed');
    const importer = new ImportProjectUseCase(projectPort, service, save);
    const replacement = {
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      projectType: 'rest' as const,
      content: yaml.replace('Saved', 'Imported'),
      expectedRevision: 2n,
      saveRequestId: randomUUID(),
    };
    await importer.execute(replacement);
    expect(
      (await get.execute(input.workspaceId, input.projectId)).content,
    ).toContain('Imported');
    await expect(
      importer.execute({ ...replacement, saveRequestId: randomUUID() }),
    ).rejects.toBeInstanceOf(SpecRevisionConflictError);
    expect(await count('lint_jobs')).toBe(3);
    expect(storage.writeText.mock.calls).toHaveLength(0);
  });
});
