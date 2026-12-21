/* eslint-disable max-lines -- Keep catalogue and recovery scenarios on the same isolated PostgreSQL/S3 setup. */
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { PLATFORM_RULESET_PRESETS } from '@apiora/contracts';
import {
  buildLintSummary,
  filterStudioLintDiagnostics,
} from '@apiora/oas-diagnostics';
import { gitCloneShallow, lintOpenApiContent } from '@apiora/oas-spectral';
import {
  CreateBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CHECK_JOB_PORT } from '@shared/tokens/port.tokens';
import {
  APP_CONFIG_PORT,
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  RULESET_PORT,
  SPECTRAL_RUNNER_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { mock } from 'jest-mock-extended';
import * as pg from 'pg';
import request from 'supertest';
import { GenericContainer, Wait } from 'testcontainers';

import type { OpenApiDiagnostic } from '@apiora/oas-diagnostics';
import type * as spectral from '@apiora/oas-spectral';
import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { StoragePort } from '@shared/ports/storage.port';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedTestContainer } from 'testcontainers';

import { ZodValidationPipe } from '@common/pipes/zod-validation.pipe';
import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { ConfigurationService } from '@infrastructure/config/configuration.service';
import * as connection from '@infrastructure/database/drizzle.client';
import { LintJobAdapter } from '@infrastructure/database/lint-job.adapter';
import { RulesetVersionAdapter } from '@infrastructure/database/ruleset-version.adapter';
import * as schema from '@infrastructure/database/schema';
import { SpecRevisionAdapter } from '@infrastructure/database/spec-revision.adapter';
import { CheckJobAdapter } from '@infrastructure/lint/check-job.adapter';
import { LintTransitionService } from '@infrastructure/lint/lint-transition.service';
import { RulesetRelintService as PrimaryRelintService } from '@infrastructure/lint/ruleset-relint.service';
import { ShadowLintProducerService } from '@infrastructure/lint/shadow-lint-producer.service';
import { PostgresStorageInitializationLock } from '@infrastructure/storage/postgres-storage-initialization-lock';
import { S3RulesetBundleAdapter } from '@infrastructure/storage/s3-ruleset-bundle.adapter';
import { S3SpecSnapshotAdapter } from '@infrastructure/storage/s3-spec-snapshot.adapter';
import { S3StorageAdapter } from '@infrastructure/storage/s3-storage.adapter';
import { OasCheckController } from '@modules/oas-check/api/controllers/oas-check.controller';
import { summarizeOasDiagnostics } from '@modules/oas-check/domain/helpers/summarize-oas-diagnostics';
import { CheckOasUseCase } from '@modules/oas-check/domain/use-cases/check-oas.use-case';
import { GetOasCheckUseCase } from '@modules/oas-check/domain/use-cases/get-oas-check.use-case';
import { ProjectController } from '@modules/project/api/controllers/project.controller';
import { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';
import { CreateProjectUseCase } from '@modules/project/domain/use-cases/create-project.use-case';
import { DeleteProjectUseCase } from '@modules/project/domain/use-cases/delete-project.use-case';
import { GetProjectUseCase } from '@modules/project/domain/use-cases/get-project.use-case';
import { GetProjectLintUseCase } from '@modules/project/domain/use-cases/get-project-lint.use-case';
import { GetProjectLintDiagnosticsUseCase } from '@modules/project/domain/use-cases/get-project-lint-diagnostics.use-case';
import { GetProjectSpecUseCase } from '@modules/project/domain/use-cases/get-project-spec.use-case';
import { ImportProjectUseCase } from '@modules/project/domain/use-cases/import-project.use-case';
import { ListProjectsUseCase } from '@modules/project/domain/use-cases/list-projects.use-case';
import { SaveProjectSpecUseCase as PrimarySaveProjectSpecUseCase } from '@modules/project/domain/use-cases/save-project-spec.use-case';
import { UpdateProjectUseCase } from '@modules/project/domain/use-cases/update-project.use-case';
import { ProjectAdapter } from '@modules/project/spi/adapters/project.adapter';
import { ProjectLintAdapter } from '@modules/project/spi/adapters/project-lint.adapter';
import { RulesetCatalogueService } from '@modules/ruleset/domain/services/ruleset-catalogue.service';
import { SeedPlatformDefaultRulesetService } from '@modules/ruleset/domain/services/seed-platform-default-ruleset.service';
import { CreateRulesetUseCase } from '@modules/ruleset/domain/use-cases/create-ruleset.use-case';
import { GetRulesetUseCase } from '@modules/ruleset/domain/use-cases/get-ruleset.use-case';
import { RulesetAdapter } from '@modules/ruleset/spi/adapters/ruleset.adapter';

import { ProjectLintSchedulerService } from '../support/legacy/project-lint-scheduler.service';
import { RulesetRelintService } from '../support/legacy/ruleset-relint.service';
import { RunProjectLintUseCase } from '../support/legacy/run-project-lint.use-case';
import { SaveProjectSpecUseCase } from '../support/legacy/save-project-spec.use-case';
import { SpectralRunnerAdapter } from '../support/legacy/spectral-runner.adapter';
import { createLocalGitRulesetFixture } from '../support/local-git-ruleset-fixture';

import type { RulesetCacheService } from '@infrastructure/lint/ruleset-cache.service';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

jest.mock('@apiora/oas-spectral', () => ({
  ...jest.requireActual<typeof spectral>('@apiora/oas-spectral'),
  gitCloneShallow: jest.fn(),
}));

const yaml = 'openapi: 3.0.3\ninfo: {title: Test, version: 1.0.0}\npaths: {}\n';
const diagnostics = [
  {
    code: 'test',
    severity: 'warn' as const,
    path: '#',
    message: 'historical A',
  },
];

describe('Immutable catalogue, promotions and resumable relints (isolated PostgreSQL + SeaweedFS)', () => {
  let postgres: StartedPostgreSqlContainer;
  let s3: StartedTestContainer;
  let pool: pg.Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let client: S3Client;
  let bucket: string;
  let versions: RulesetVersionAdapter;
  let bundles: S3RulesetBundleAdapter;
  let revisions: SpecRevisionAdapter;
  let snapshots: S3SpecSnapshotAdapter;
  let jobs: LintJobAdapter;
  let catalogue: RulesetCatalogueService;
  let rulesetId: string;
  let root: string;

  function storageClient(secretAccessKey: string) {
    return new S3Client({
      endpoint: `http://${s3.getHost()}:${s3.getMappedPort(8333)}`,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: 'test-access',
        secretAccessKey,
      },
      maxAttempts: 1,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('ruleset_catalogue_test')
      .start();
    s3 = await new GenericContainer('chrislusf/seaweedfs:4.52')
      .withCommand(['mini', '-dir=/data'])
      .withEnvironment({
        AWS_ACCESS_KEY_ID: 'test-access',
        AWS_SECRET_ACCESS_KEY: 'test-secret-key',
      })
      .withExposedPorts(8333)
      .withWaitStrategy(Wait.forHttp('/healthz', 8333))
      .start();
    pool = new pg.Pool({
      connectionString: postgres.getConnectionUri(),
      max: 10,
    });
    db = drizzle(pool, { schema });
    await migrate(db, {
      migrationsFolder: resolve(__dirname, '../../drizzle'),
    });
    client = storageClient('test-secret-key');
  });

  afterAll(async () => {
    client?.destroy();
    await pool?.end();
    await s3?.stop();
    await postgres?.stop();
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE workspaces, rulesets CASCADE');
    bucket = `bundles-${randomUUID()}`;
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    versions = new RulesetVersionAdapter(db, 'spectral-legacy-v1');
    bundles = new S3RulesetBundleAdapter(client, bucket);
    snapshots = new S3SpecSnapshotAdapter(client, bucket);
    revisions = new SpecRevisionAdapter(db, 'spectral-legacy-v1');
    jobs = new LintJobAdapter(db);
    catalogue = new RulesetCatalogueService(
      mock<RulesetPort>(),
      versions,
      bundles,
      mock<AppConfigPort>(),
      new S3StorageAdapter(client, bucket),
    );
    rulesetId = randomUUID();
    await pool.query(
      `INSERT INTO rulesets(id,name,slug,storage_key,is_platform_default) VALUES ($1,'Business','business','unused',true)`,
      [rulesetId],
    );
    root = await mkdtemp(join(tmpdir(), 'apiora-catalogue-'));
    await mkdir(join(root, 'functions'));
    await writeFile(
      join(root, 'ruleset.yaml'),
      'extends: [./custom.mjs, ./needs.yaml]\nrules: {}\n',
    );
    await writeFile(
      join(root, 'custom.mjs'),
      "import check from './functions/check.mjs'; export default {rules:{test:{given:'$',then:{function:check}}}};",
    );
    await writeFile(join(root, 'needs.yaml'), 'rules: {}\n');
    await writeFile(
      join(root, 'functions/check.mjs'),
      "export default () => [{message:'A'}];",
    );
    jest.spyOn(connection, 'getDb').mockReturnValue(db);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    if (root) await rm(root, { recursive: true, force: true });
  });
  const sync = () =>
    catalogue.synchronizeDirectory(rulesetId, root, 'ruleset.yaml');
  async function project() {
    const workspaceId = randomUUID();
    const id = randomUUID();
    await pool.query(
      `INSERT INTO workspaces(id,name,slug,email,password_hash) VALUES ($1,$3,$3,$2,'unused')`,
      [workspaceId, `${workspaceId}@example.test`, workspaceId],
    );
    await pool.query(
      `INSERT INTO projects(id,workspace_id,title,slug) VALUES ($1,$2,'Test','test')`,
      [id, workspaceId],
    );
    return { id, workspaceId, specRevision: 0n };
  }
  async function save(
    project: { id: string; workspaceId: string },
    expectedRevision = 0n,
  ) {
    return revisions.save(
      {
        projectId: project.id,
        workspaceId: project.workspaceId,
        saveRequestId: randomUUID(),
        expectedRevision,
        content: yaml,
      },
      await snapshots.put(project.id, yaml),
    );
  }

  function revisionService(ids: string[] = []) {
    return new ProjectSpecRevisionService(
      revisions,
      snapshots,
      mock<AppConfigPort>({ s3ProjectIds: ids }),
      versions,
      bundles,
    );
  }
  function fileRunner(
    storage: StoragePort,
    service: ProjectSpecRevisionService,
  ) {
    return new RunProjectLintUseCase(
      new ProjectAdapter({ linterEngineId: 'spectral-legacy-v1' }),
      new ProjectLintAdapter(),
      storage,
      new SpectralRunnerAdapter(
        mock<ConfigurationService>(),
        mock<RulesetCacheService>(),
      ),
      mock<RulesetPort>(),
      mock<AppConfigPort & { fixtureRoot: string }>({ fixtureRoot: root }),
      service,
    );
  }

  it('syncs without promotion, deduplicates verified bytes, and versions transitive MJS and Needs', async () => {
    const a = await sync();
    const p = await project();
    expect(await versions.activeForProject(p.id)).toBeNull();
    expect((await sync()).id).toBe(a.id);
    const promotion = await catalogue.promote(rulesetId, a.id);
    expect(await catalogue.promote(rulesetId, a.id)).toEqual(promotion);
    expect(
      (await pool.query('SELECT * FROM ruleset_promotions')).rowCount,
    ).toBe(1);
    await writeFile(
      join(root, 'functions/check.mjs'),
      "export default () => [{message:'B'}];",
    );
    const b = await sync();
    expect(b.bundleHash).not.toBe(a.bundleHash);
    expect((await versions.activeForProject(p.id))!.id).toBe(a.id);
    await writeFile(join(root, 'needs.yaml'), 'rules: {}\n# changed Needs\n');
    const needs = await sync();
    expect(needs.bundleHash).not.toBe(b.bundleHash);
    expect(await bundles.read(a)).toBeDefined();
    expect((await versions.list(rulesetId)).length).toBe(3);
  });

  it('uses the promoted version on subsequent saves and rejects old publications immediately, preserving history', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    const p = await project();
    await save(p);
    const first = (await jobs.claim('first', 'spectral-legacy-v1', 10000))!;
    expect(await jobs.publish(first.id, first.leaseToken, diagnostics)).toBe(
      true,
    );
    const next = await save(p, 1n);
    const old = (await jobs.claim('old', 'spectral-legacy-v1', 10000))!;
    expect(old.id).toBe(next.jobId);
    await writeFile(
      join(root, 'functions/check.mjs'),
      "export default () => [{message:'B'}];",
    );
    const b = await sync();
    await catalogue.promote(rulesetId, b.id);
    expect(await jobs.renew(old.id, old.leaseToken, 10000)).toBe(false);
    expect(
      await jobs.publish(old.id, old.leaseToken, [
        { ...diagnostics[0], message: 'obsolete' },
      ]),
    ).toBe(false);
    const history = await new ProjectLintAdapter().findByProjectId(p.id);
    expect(history!.diagnostics).toEqual(diagnostics);
    expect(history!.stale).toBe(true);
    const ack = await save(p, 2n);
    expect(
      (
        await pool.query(
          'SELECT ruleset_version_id FROM lint_jobs WHERE id=$1',
          [ack.jobId],
        )
      ).rows[0].ruleset_version_id,
    ).toBe(b.id);
    expect((await bundles.read(a)).length).toBeGreaterThan(0);
  });

  it('serializes concurrent promotions and permits rollback by a new promotion', async () => {
    const a = await sync();
    await writeFile(
      join(root, 'functions/check.mjs'),
      "export default () => [{message:'B'}];",
    );
    const b = await sync();
    const p = await project();
    const events = await Promise.all([
      catalogue.promote(rulesetId, a.id),
      catalogue.promote(rulesetId, b.id),
    ]);
    expect(new Set(events.map((e) => e.promotionId)).size).toBe(2);
    expect([a.id, b.id]).toContain((await versions.activeForProject(p.id))!.id);
    await catalogue.promote(rulesetId, b.id);
    const before = (await pool.query('SELECT * FROM ruleset_promotions'))
      .rowCount!;
    await catalogue.promote(rulesetId, a.id);
    expect((await versions.activeForProject(p.id))!.id).toBe(a.id);
    expect(
      (await pool.query('SELECT * FROM ruleset_promotions')).rowCount,
    ).toBe(before + 1);
  });

  it('refuses corrupt S3 content on read and promotion without changing the active version', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    await writeFile(join(root, 'needs.yaml'), 'rules: {}\n# B\n');
    const b = await sync();
    const p = await project();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: b.reference.key,
        Body: 'corrupt',
      }),
    );
    await expect(bundles.read(b)).rejects.toThrow('SHA-256');
    await expect(catalogue.promote(rulesetId, b.id)).rejects.toThrow('SHA-256');
    await expect(sync()).rejects.toThrow('SHA-256');
    expect((await versions.activeForProject(p.id))!.id).toBe(a.id);
  });

  it('checkpoints batches, fences an expired lease, resumes after interruption, and coalesces to the effective version', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    const one = await project();
    const two = await project();
    await save(one);
    await save(two);
    const first = (await versions.claimPromotion())!;
    const page = await versions.projects(first, 1);
    await versions.enqueueBatch(first, page);
    const second = (await versions.claimPromotion())!;
    expect(second.cursor).toBe(page[0].id);
    const remaining = await versions.projects(second, 1);
    expect(remaining[0].id).not.toBe(page[0].id);
    await pool.query(
      "UPDATE ruleset_promotions SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [second.id],
    );
    const before = (await pool.query('SELECT count(*) FROM lint_jobs')).rows[0]
      .count;
    await expect(versions.enqueueBatch(second, remaining)).rejects.toThrow(
      'lease',
    );
    expect(
      (await pool.query('SELECT count(*) FROM lint_jobs')).rows[0].count,
    ).toBe(before);
    const resumed = (await versions.claimPromotion())!;
    expect(resumed.leaseToken).not.toBe(second.leaseToken);
    await writeFile(join(root, 'needs.yaml'), 'rules: {}\n# B\n');
    const b = await sync();
    await catalogue.promote(rulesetId, b.id);
    await versions.enqueueBatch(resumed, remaining);
    const current = (
      await pool.query(
        'SELECT j.ruleset_version_id FROM lint_jobs j JOIN project_lint_state s ON s.requested_job_id=j.id WHERE j.project_id=$1',
        [remaining[0].id],
      )
    ).rows[0];
    expect(current.ruleset_version_id).toBe(b.id);
    await expect(versions.enqueueBatch(resumed, remaining)).rejects.toThrow(
      'lease',
    );
    expect(
      (
        await pool.query(
          'SELECT project_id,request_id,count(*) FROM lint_jobs GROUP BY project_id,request_id HAVING count(*)>1',
        )
      ).rowCount,
    ).toBe(0);
  });

  it('bootstraps filesystem projects once and rediscovers committed legacy jobs after a process restart', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    const p = await project();
    const storage = mock<StoragePort>();
    storage.readText.mockResolvedValue(yaml);
    const scheduler = mock<ProjectLintSchedulerService>();
    const revisionService = new ProjectSpecRevisionService(
      revisions,
      snapshots,
      mock<AppConfigPort>({ s3ProjectIds: [p.id] }),
      versions,
      bundles,
    );
    const worker = new RulesetRelintService(
      versions,
      storage,
      revisionService,
      scheduler,
      mock<RunProjectLintUseCase>(),
    );
    await worker.processOnce();
    expect((await revisions.current(p.workspaceId, p.id))!.revision).toBe(1n);
    const count = (await pool.query('SELECT count(*) FROM lint_jobs')).rows[0]
      .count;
    scheduler.schedule.mockClear();
    await pool.query(
      "UPDATE lint_jobs SET available_at=clock_timestamp()-interval '1 second'",
    );
    const restarted = new RulesetRelintService(
      versions,
      storage,
      revisionService,
      scheduler,
      mock<RunProjectLintUseCase>(),
    );
    await restarted.processOnce();
    expect(
      (await pool.query('SELECT count(*) FROM lint_jobs')).rows[0].count,
    ).toBe(count);
    expect(scheduler.schedule.mock.calls).toContainEqual([p.workspaceId, p.id]);
    const state = await revisions.current(p.workspaceId, p.id);
    expect(
      await revisions.publishLegacy(
        {
          projectId: p.id,
          lintedAt: new Date(),
          hasErrors: false,
          diagnostics: [],
          rulesetId,
        },
        state!.revision,
        state!.generation,
        a.id,
      ),
    ).toBe(true);
    expect(
      await revisions.publishLegacy(
        {
          projectId: p.id,
          lintedAt: new Date(),
          hasErrors: false,
          diagnostics: [],
          rulesetId,
        },
        state!.revision,
        state!.generation,
        a.id,
      ),
    ).toBe(false);
  });

  it('creates requests atomically when changing selections and switching the platform default', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    const p = await project();
    await save(p);
    const otherId = randomUUID();
    await pool.query(
      `INSERT INTO rulesets(id,name,slug,storage_key) VALUES ($1,'Other','other','unused')`,
      [otherId],
    );
    const b = await catalogue.synchronizeDirectory(
      otherId,
      root,
      'ruleset.yaml',
    );
    await catalogue.promote(otherId, b.id);
    await Promise.all([
      new ProjectAdapter({ linterEngineId: 'spectral-legacy-v1' }).update(
        p.workspaceId,
        p.id,
        {
          activeRulesetId: otherId,
        },
      ),
      save(p, 1n),
    ]);
    const job = (
      await pool.query(
        'SELECT j.* FROM lint_jobs j JOIN project_lint_state s ON s.requested_job_id=j.id WHERE j.project_id=$1',
        [p.id],
      )
    ).rows[0];
    expect(job.ruleset_version_id).toBe(b.id);
    await catalogue.promote(otherId, b.id, true);
    await new ProjectAdapter({ linterEngineId: 'spectral-legacy-v1' }).update(
      p.workspaceId,
      p.id,
      {
        activeRulesetId: null,
      },
    );
    expect((await versions.activeForProject(p.id))!.id).toBe(b.id);
    const event = (
      await pool.query(
        "SELECT * FROM ruleset_promotions WHERE ruleset_id=$1 AND reason='promotion' ORDER BY created_at DESC LIMIT 1",
        [otherId],
      )
    ).rows[0];
    expect(event.include_implicit).toBe(true);
    const created = await new ProjectAdapter({
      linterEngineId: 'spectral-legacy-v1',
    }).create({
      workspaceId: p.workspaceId,
      title: 'New project',
      slug: 'new-project',
      description: '',
      projectType: 'rest',
      specFamily: 'openapi',
      specVersion: '3.0.3',
      documentVersion: '1.0.0',
      currentStep: 'info',
    });
    const creation = (
      await pool.query(
        "SELECT * FROM ruleset_promotions WHERE target_project_id=$1 AND reason='creation'",
        [created.id],
      )
    ).rows[0] as { version_id: string };
    expect(creation.version_id).toBe(b.id);
  });

  it('keeps an in-flight filesystem save across promotion while fencing the old unversioned publisher', async () => {
    const a = await sync();
    const p = await project();
    const states = new ProjectLintAdapter();
    await states.upsert({
      projectId: p.id,
      lintedAt: new Date(),
      hasErrors: false,
      diagnostics,
      rulesetId,
    });
    const revisionService = new ProjectSpecRevisionService(
      revisions,
      snapshots,
      mock<AppConfigPort>({ s3ProjectIds: [] }),
      versions,
      bundles,
    );
    const storage = mock<StoragePort>();
    storage.writeText.mockImplementation(async () => {
      await catalogue.promote(rulesetId, a.id);
    });
    const saveUseCase = new SaveProjectSpecUseCase(
      new ProjectAdapter({ linterEngineId: 'spectral-legacy-v1' }),
      storage,
      mock<ProjectLintPort>(),
      mock<ProjectLintSchedulerService>(),
      revisionService,
    );
    await expect(
      saveUseCase.execute({
        projectId: p.id,
        workspaceId: p.workspaceId,
        content: yaml,
      }),
    ).resolves.toEqual({ format: 'yaml', content: yaml });
    expect(
      (
        await pool.query('SELECT spec_revision FROM projects WHERE id=$1', [
          p.id,
        ])
      ).rows[0].spec_revision,
    ).toBe('0');
    await states.upsert({
      projectId: p.id,
      lintedAt: new Date(),
      hasErrors: false,
      diagnostics: [],
      rulesetId,
    });
    expect((await states.findByProjectId(p.id))!.diagnostics).toEqual(
      diagnostics,
    );
  });

  it('imports the Business preset as a pinned candidate with Needs without rewriting the legacy catalogue', async () => {
    const rulesets = mock<RulesetPort>();
    const config = {
      rulesetGitSource: {
        repoUrl: 'https://example.test/rules.git',
        ref: 'main',
      },
    } as AppConfigPort;
    rulesets.findById.mockResolvedValue({
      id: rulesetId,
      slug: 'bpce-business-api',
      git: null,
    } as Awaited<ReturnType<RulesetPort['findById']>>);
    jest
      .mocked(gitCloneShallow)
      .mockImplementation(async (_url, _ref, target) => {
        await cp(root, target, { recursive: true });
        await mkdir(join(target, 'rulesets'));
        await writeFile(
          join(target, 'rulesets/main-businessapi-release-ruleset.yaml'),
          'extends: ../custom.mjs\nrules: {}\n',
        );
        return 'a'.repeat(40);
      });
    const service = new RulesetCatalogueService(
      rulesets,
      versions,
      bundles,
      config,
      new S3StorageAdapter(client, bucket),
    );
    const candidate = await service.sync(rulesetId);
    expect(candidate.commitSha).toBe('a'.repeat(40));
    const object = JSON.parse(
      Buffer.from(await bundles.read(candidate)).toString(),
    ) as { manifest: { files: { path: string }[] } };
    expect(object.manifest.files.map((file) => file.path)).toContain(
      '.apiora/needs.yaml',
    );
    expect(object.manifest.files.map((file) => file.path)).toContain(
      'rulesets/main-businessapi-release-ruleset.yaml',
    );
    rulesets.findById.mockResolvedValue({
      id: rulesetId,
      slug: 'custom',
      git: {
        repoUrl: 'https://example.test/rules.git',
        ref: 'main',
        entryPath: 'ruleset.yaml',
        commitSha: null,
        syncedAt: null,
      },
    } as Awaited<ReturnType<RulesetPort['findById']>>);
    const custom = await service.sync(rulesetId);
    const customObject = JSON.parse(
      Buffer.from(await bundles.read(custom)).toString(),
    ) as { manifest: { files: { path: string }[] } };
    expect(
      customObject.manifest.files.some((file) =>
        file.path.startsWith('.apiora/'),
      ),
    ).toBe(false);
    expect(rulesets.update.mock.calls).toHaveLength(0);
    expect(
      (await pool.query('SELECT * FROM ruleset_active_versions')).rowCount,
    ).toBe(0);
  });

  it('executes the existing Business BPCE fixture from S3 through the legacy worker with identical Studio diagnostics', async () => {
    const packageRoot = resolve(__dirname, '../../../../packages/oas-spectral');
    const entry = 'fixtures/business-bpce/ruleset.yaml';
    const version = await catalogue.synchronizeDirectory(
      rulesetId,
      packageRoot,
      entry,
    );
    const content = await readFile(
      join(packageRoot, 'fixtures/business-bpce/valid.yaml'),
      'utf8',
    );
    const runner = new SpectralRunnerAdapter(
      mock<ConfigurationService>(),
      mock<RulesetCacheService>(),
    );
    const actual = await runner.lintContent(content, {
      attachPositions: false,
      rulesetBundle: {
        hash: version.bundleHash,
        bytes: await bundles.read(version),
      },
    });
    const reference = await lintOpenApiContent(content, {
      attachPositions: false,
      rulesetRef: { kind: 'file', path: join(packageRoot, entry) },
    });
    expect(actual).toEqual(filterStudioLintDiagnostics(reference));
  });

  it('isolates an inaccessible legacy file, preserves its retry durably and still dispatches other jobs', async () => {
    const a = await sync();
    const { promotionId } = await catalogue.promote(rulesetId, a.id);
    const list = [await project(), await project(), await project()].sort(
      (a, b) => a.id.localeCompare(b.id),
    );
    const inaccessible = list[1];
    const ready = await project();
    await save(ready);
    const storage = mock<StoragePort>();
    storage.readText.mockImplementation((key) =>
      key.includes(inaccessible.id)
        ? Promise.reject(new Error('Legacy file inaccessible'))
        : Promise.resolve(yaml),
    );
    const scheduler = mock<ProjectLintSchedulerService>();
    const service = revisionService(list.map((p) => p.id));
    const worker = new RulesetRelintService(
      versions,
      storage,
      service,
      scheduler,
      mock<RunProjectLintUseCase>(),
    );
    await worker.processOnce();
    expect(
      await revisions.current(inaccessible.workspaceId, inaccessible.id),
    ).toBeNull();
    for (const item of [list[0], list[2], ready]) {
      expect(
        (await revisions.current(item.workspaceId, item.id))!.revision,
      ).toBe(1n);
      expect(scheduler.schedule.mock.calls).toContainEqual([
        item.workspaceId,
        item.id,
      ]);
    }
    const retry = (
      await pool.query(
        'SELECT * FROM ruleset_promotions WHERE parent_id=$1 AND target_project_id=$2',
        [promotionId, inaccessible.id],
      )
    ).rows[0] as { id: string; completed_at: Date | null };
    expect(retry.completed_at).toBeNull();
    await worker.processOnce(); // Finish scanning the parent even though the targeted retry remains pending.
    expect(
      (
        await pool.query(
          'SELECT completed_at FROM ruleset_promotions WHERE id=$1',
          [promotionId],
        )
      ).rows[0].completed_at,
    ).not.toBeNull();
    storage.readText.mockResolvedValue(yaml);
    await pool.query(
      "UPDATE ruleset_promotions SET available_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [retry.id],
    );
    const restarted = new RulesetRelintService(
      versions,
      storage,
      service,
      scheduler,
      mock<RunProjectLintUseCase>(),
    );
    await restarted.processOnce();
    expect(
      (await revisions.current(inaccessible.workspaceId, inaccessible.id))!
        .revision,
    ).toBe(1n);
    await restarted.processOnce();
    expect(
      (
        await pool.query(
          'SELECT completed_at FROM ruleset_promotions WHERE id=$1',
          [retry.id],
        )
      ).rows[0].completed_at,
    ).not.toBeNull();
    expect(
      (
        await pool.query(
          'SELECT count(*) FROM ruleset_promotions WHERE parent_id=$1 AND target_project_id=$2',
          [promotionId, inaccessible.id],
        )
      ).rows[0].count,
    ).toBe('1');
    expect(
      (
        await pool.query(
          'SELECT count(*) FROM project_spec_revisions WHERE project_id=$1',
          [inaccessible.id],
        )
      ).rows[0].count,
    ).toBe('1');
  });

  it('renews a short promotion lease while storage outlasts its original deadline', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    const p = await project();
    const storage = mock<StoragePort>();
    storage.readText.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      expect(await versions.claimPromotion(300)).toBeNull();
      return yaml;
    });
    const renew = jest.spyOn(versions, 'renewPromotion');
    await new RulesetRelintService(
      versions,
      storage,
      revisionService([p.id]),
      mock<ProjectLintSchedulerService>(),
      mock<RunProjectLintUseCase>(),
    ).processOnce(300);
    expect(renew.mock.calls.length).toBeGreaterThan(1);
    expect((await revisions.current(p.workspaceId, p.id))!.revision).toBe(1n);
    const expired = (await versions.claimPromotion())!;
    await pool.query(
      "UPDATE ruleset_promotions SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [expired.id],
    );
    expect(await versions.renewPromotion(expired, 300)).toBe(false);
    const replacement = (await versions.claimPromotion())!;
    expect(await versions.renewPromotion(expired, 300)).toBe(false);
    expect(replacement.leaseToken).not.toBe(expired.leaseToken);
    await expect(versions.enqueueBatch(expired, [])).rejects.toThrow('lease');
  });

  it('relints every consumer without migrating projects absent from the S3 activation list', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    const legacy = await project();
    const specDirectory = join(
      root,
      `w/${legacy.workspaceId}/projects/${legacy.id}`,
    );
    await mkdir(specDirectory, { recursive: true });
    await writeFile(join(specDirectory, 'spec.yaml'), yaml);
    const migrated = await project();
    await save(migrated);
    const storage = mock<StoragePort>();
    storage.readText.mockResolvedValue(yaml);
    storage.exists.mockResolvedValue(true);
    const service = revisionService();
    const put = jest.spyOn(snapshots, 'put');
    const scheduler = mock<ProjectLintSchedulerService>();
    const worker = new RulesetRelintService(
      versions,
      storage,
      service,
      scheduler,
      fileRunner(storage, service),
    );
    await worker.processOnce();
    await worker.processOnce();
    await pool.query(
      "UPDATE ruleset_promotions SET available_at=clock_timestamp()-interval '1 second' WHERE target_project_id=$1",
      [legacy.id],
    );
    await worker.processOnce();
    let state = await new ProjectLintAdapter().findByProjectId(legacy.id);
    expect(state!.diagnostics.map((d) => d.message)).toEqual(['A']);
    expect(state!.stale).toBe(false);
    expect(
      (
        await pool.query(
          'SELECT completed_at FROM ruleset_promotions WHERE target_project_id=$1',
          [legacy.id],
        )
      ).rows[0].completed_at,
    ).not.toBeNull();
    await writeFile(
      join(root, 'functions/check.mjs'),
      "export default () => [{message:'B'}];",
    );
    const b = await sync();
    await catalogue.promote(rulesetId, b.id);
    expect(
      (await new ProjectLintAdapter().findByProjectId(legacy.id))!.stale,
    ).toBe(true);
    await worker.processOnce();
    await worker.processOnce();
    await pool.query(
      "UPDATE ruleset_promotions SET available_at=clock_timestamp()-interval '1 second' WHERE target_project_id=$1 AND completed_at IS NULL",
      [legacy.id],
    );
    await worker.processOnce();
    state = await new ProjectLintAdapter().findByProjectId(legacy.id);
    expect(state!.diagnostics.map((d) => d.message)).toEqual(['B']);
    expect(state!.stale).toBe(false);
    expect(
      (
        await pool.query('SELECT spec_revision FROM projects WHERE id=$1', [
          legacy.id,
        ])
      ).rows[0].spec_revision,
    ).toBe('0');
    expect(await revisions.current(legacy.workspaceId, legacy.id)).toBeNull();
    expect(put.mock.calls).toHaveLength(0);
    expect(
      (
        await pool.query('SELECT * FROM lint_jobs WHERE project_id=$1', [
          legacy.id,
        ])
      ).rowCount,
    ).toBe(0);
    const spec = await new GetProjectSpecUseCase(
      new ProjectAdapter({ linterEngineId: 'spectral-legacy-v1' }),
      storage,
      service,
    ).execute(legacy.workspaceId, legacy.id);
    expect(spec.etag).toBe(`"${legacy.id}:0"`);
    await expect(
      new SaveProjectSpecUseCase(
        new ProjectAdapter({ linterEngineId: 'spectral-legacy-v1' }),
        storage,
        new ProjectLintAdapter(),
        scheduler,
        service,
      ).execute({
        workspaceId: legacy.workspaceId,
        projectId: legacy.id,
        content: yaml,
      }),
    ).resolves.toEqual({ format: 'yaml', content: yaml });
    expect(put.mock.calls).toHaveLength(0);
    expect(
      (await new ProjectLintAdapter().findByProjectId(legacy.id))!.stale,
    ).toBe(true); // The filesystem save fences in-flight work too.
  });

  it('rejects a filesystem publication after the targeted promotion lease is lost', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    const p = await project();
    const parent = (await versions.claimPromotion())!;
    await versions.enqueueBatch(parent, [p], [p.id]);
    const rest = (await versions.claimPromotion())!;
    await versions.enqueueBatch(rest, []);
    await pool.query(
      "UPDATE ruleset_promotions SET available_at=clock_timestamp()-interval '1 second' WHERE target_project_id=$1",
      [p.id],
    );
    const event = (await versions.claimPromotion())!;
    const generation = (await revisions.beginLegacyFile(p.id, a.id))!;
    await pool.query(
      "UPDATE ruleset_promotions SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [event.id],
    );
    expect(
      await revisions.publishLegacy(
        {
          projectId: p.id,
          lintedAt: new Date(),
          hasErrors: false,
          diagnostics,
          rulesetId,
        },
        0n,
        generation,
        a.id,
        event,
      ),
    ).toBe(false);
    expect(
      (
        await pool.query(
          'SELECT completed_at FROM ruleset_promotions WHERE id=$1',
          [event.id],
        )
      ).rows[0].completed_at,
    ).toBeNull();
    expect(
      (await new ProjectLintAdapter().findByProjectId(p.id))!.diagnostics,
    ).toEqual([]);
  });

  it('keeps legacy publication authorized while a shadow from another engine exists', async () => {
    const a = await sync();
    await catalogue.promote(rulesetId, a.id);
    const p = await project();
    const saved = await save(p);
    const shadow = await jobs.requestShadow(
      saved.jobId,
      'spectral-piscina-v1:' + 'a'.repeat(64),
    );
    expect(shadow!.publicationMode).toBe('shadow');
    expect(
      await revisions.publishLegacy(
        {
          projectId: p.id,
          lintedAt: new Date(),
          diagnostics,
          hasErrors: false,
          rulesetId,
        },
        1n,
        saved.generation,
        a.id,
      ),
    ).toBe(true);
    expect(
      (await new ProjectLintAdapter().findByProjectId(p.id))!.diagnostics,
    ).toEqual(diagnostics);
  });

  it('retains complete legacy publication when a newer analysis is degraded, and fences old generations', async () => {
    await writeFile(
      join(root, 'functions/check.mjs'),
      "export default value => { if (value.info.title === 'Broken') throw new Error('injected rule failure'); return [{message:'A'}]; };",
    );
    const version = await sync();
    await catalogue.promote(rulesetId, version.id);
    const p = await project();
    const runner = fileRunner(mock<StoragePort>(), revisionService([p.id]));
    const first = await save(p);
    expect(
      await runner.execute({ workspaceId: p.workspaceId, projectId: p.id }),
    ).toBe(true);
    const published = (
      await pool.query('SELECT * FROM project_lint_state WHERE project_id=$1', [
        p.id,
      ])
    ).rows[0];
    const content = yaml.replace('title: Test', 'title: Broken');
    const second = await revisions.save(
      {
        projectId: p.id,
        workspaceId: p.workspaceId,
        saveRequestId: randomUUID(),
        expectedRevision: 1n,
        content,
      },
      await snapshots.put(p.id, content),
    );
    const requested = (
      await pool.query('SELECT * FROM project_lint_state WHERE project_id=$1', [
        p.id,
      ])
    ).rows[0];
    expect(requested.diagnostics).toEqual(published.diagnostics);
    expect(
      await runner.execute({ workspaceId: p.workspaceId, projectId: p.id }),
    ).toBe(false);
    const degraded = (
      await pool.query('SELECT * FROM lint_jobs WHERE id=$1', [second.jobId])
    ).rows[0];
    expect(degraded).toMatchObject({
      status: 'degraded',
      result_quality: 'degraded',
      result_diagnostics: expect.any(Array),
      result_raw_diagnostics: expect.any(Array),
    });
    expect(degraded.result_raw_diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'spectral-ruleset-runtime' }),
      ]),
    );
    expect(degraded.finished_at).toBeInstanceOf(Date);
    expect(
      (
        await pool.query(
          'SELECT * FROM project_lint_state WHERE project_id=$1',
          [p.id],
        )
      ).rows[0],
    ).toEqual(requested);
    expect(requested.requested_generation).toBe(second.generation.toString());
    expect(requested.requested_job_id).toBe(second.jobId);
    expect(requested.published_generation).toBe(first.generation.toString());
    expect(requested.published_job_id).toBe(first.jobId);
    const third = await save(p, 2n);
    const pending = (
      await pool.query('SELECT * FROM project_lint_state WHERE project_id=$1', [
        p.id,
      ])
    ).rows[0];
    for (const [revision, generation] of [
      [1n, first.generation],
      [2n, second.generation],
    ] as const) {
      expect(
        await revisions.publishLegacy(
          {
            projectId: p.id,
            lintedAt: new Date(),
            hasErrors: false,
            diagnostics,
            rulesetId,
          },
          revision,
          generation,
          version.id,
        ),
      ).toBe(false);
    }
    expect(pending.requested_generation).toBe(third.generation.toString());
    expect(
      (
        await pool.query(
          'SELECT * FROM project_lint_state WHERE project_id=$1',
          [p.id],
        )
      ).rows[0],
    ).toEqual(pending);
    expect(
      (
        await pool.query('SELECT status FROM lint_jobs WHERE id=$1', [
          second.jobId,
        ])
      ).rows[0].status,
    ).toBe('degraded');
  });

  it('counts equal diagnostics with different positions as different in the shadow report', async () => {
    const version = await sync();
    await catalogue.promote(rulesetId, version.id);
    const p = await project();
    const saved = await save(p);
    expect(
      await fileRunner(mock<StoragePort>(), revisionService([p.id])).execute({
        workspaceId: p.workspaceId,
        projectId: p.id,
      }),
    ).toBe(true);
    const published = (
      await pool.query('SELECT * FROM project_lint_state WHERE project_id=$1', [
        p.id,
      ])
    ).rows[0];
    const primary = (
      await pool.query(
        'SELECT result_raw_diagnostics, result_diagnostics FROM lint_jobs WHERE id=$1',
        [saved.jobId],
      )
    ).rows[0] as {
      result_raw_diagnostics: OpenApiDiagnostic[];
      result_diagnostics: OpenApiDiagnostic[];
    };
    const engineId = 'spectral-piscina-v1:' + 'a'.repeat(64);
    await jobs.requestShadow(saved.jobId, engineId);
    const claimed = (await jobs.claim('positions-test', engineId, 5000, {
      publicationMode: 'shadow',
      protocolVersion: 1,
      policyId: 'studio-v1',
    }))!;
    const shifted = (items: OpenApiDiagnostic[]) =>
      items.map((item) => ({ ...item, line: (item.line ?? 0) + 1 }));
    expect(
      await jobs.finishShadow(claimed, {
        quality: 'complete',
        raw: shifted(primary.result_raw_diagnostics),
        studio: shifted(primary.result_diagnostics),
      }),
    ).toBe(true);
    const report = await jobs.compareShadows(engineId, [p.id]);
    expect(report.counts).toEqual({
      identical: 0,
      different: 1,
      notComparable: 0,
      unhealthy: 0,
    });
    expect(report.comparisons[0]).toMatchObject({
      status: 'different',
      raw: { identical: true, positions: { status: 'different' } },
      studio: { identical: true, positions: { status: 'different' } },
    });
    expect(
      (
        await pool.query(
          'SELECT * FROM project_lint_state WHERE project_id=$1',
          [p.id],
        )
      ).rows[0],
    ).toEqual(published);
  });

  it('compares the six BPCE references through NestJS saves and legacy scheduling, PostgreSQL, S3 and the shadow CLI', async () => {
    const cli = resolve(__dirname, '../../../linter/dist/main.js');
    const exec = promisify(execFile);
    const engineId = (
      await exec(process.execPath, [cli, '--engine-id'])
    ).stdout.trim();
    const referencesUrl = pathToFileURL(
      resolve(
        __dirname,
        '../../../../packages/oas-spectral/fixtures/business-reference-cases.ts',
      ),
    ).href;
    const cases = JSON.parse(
      (
        await exec(process.execPath, [
          '--input-type=module',
          '-e',
          `import { businessReferenceCases } from ${JSON.stringify(referencesUrl)}; console.log(JSON.stringify(businessReferenceCases));`,
        ])
      ).stdout,
    ) as Record<string, string>;
    const version = await catalogue.synchronizeDirectory(
      rulesetId,
      resolve(__dirname, '../../../../packages/oas-spectral'),
      'fixtures/business-bpce/ruleset.yaml',
    );
    await catalogue.promote(rulesetId, version.id);
    const p = await project(),
      excluded = await project();
    await save(excluded);
    const service = revisionService([p.id]);
    expect(
      await new ShadowLintProducerService(
        mock<ConfigurationService>({
          shadowEngineId: engineId,
          shadowProjectIds: [],
        }),
      ).processOnce(),
    ).toBe(0);
    const configuration = mock<ConfigurationService>({
      shadowEngineId: engineId,
      shadowProjectIds: [p.id],
    });
    const module = await Test.createTestingModule({
      providers: [
        SaveProjectSpecUseCase,
        RunProjectLintUseCase,
        ProjectLintSchedulerService,
        ShadowLintProducerService,
        { provide: ConfigurationService, useValue: configuration },
        { provide: ProjectSpecRevisionService, useValue: service },
        {
          provide: PROJECT_PORT,
          useValue: new ProjectAdapter({
            linterEngineId: 'spectral-legacy-v1',
          }),
        },
        { provide: PROJECT_LINT_PORT, useValue: new ProjectLintAdapter() },
        { provide: STORAGE_PORT, useValue: mock<StoragePort>() },
        { provide: RULESET_PORT, useValue: mock<RulesetPort>() },
        {
          provide: APP_CONFIG_PORT,
          useValue: mock<AppConfigPort & { fixtureRoot: string }>({
            fixtureRoot: root,
          }),
        },
        {
          provide: SPECTRAL_RUNNER_PORT,
          useValue: new SpectralRunnerAdapter(
            configuration,
            mock<RulesetCacheService>(),
          ),
        },
      ],
    }).compile();
    await module.init();
    const daemonEnv = {
      ...process.env,
      DATABASE_URL: postgres.getConnectionUri(),
      APIORA_LINTER_SHADOW_ENGINE_ID: engineId,
      APIORA_S3_BUCKET: bucket,
      APIORA_S3_ENDPOINT: `http://${s3.getHost()}:${s3.getMappedPort(8333)}`,
      APIORA_S3_ACCESS_KEY_ID: 'test-access',
      APIORA_S3_SECRET_ACCESS_KEY: 'test-secret-key',
      APIORA_LINTER_POLL_MS: '20',
      APIORA_LINTER_THREADS: '1',
    };
    const child = spawn(process.execPath, [cli, '--consume-shadow'], {
      env: daemonEnv,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (data: Buffer) => {
      stderr = (stderr + data.toString()).slice(-4000);
    });
    const exited = new Promise<void>((done, reject) => {
      child.once('exit', () => done());
      child.once('error', reject);
    });
    const waitFor = async (check: () => Promise<boolean>) => {
      const deadline = Date.now() + 15000;
      while (!(await check())) {
        if (child.exitCode !== null || Date.now() > deadline)
          throw new Error(`Shadow comparison timed out: ${stderr}`);
        await new Promise((done) => setTimeout(done, 30));
      }
    };
    try {
      let revision = 0n;
      for (const content of Object.values(cases)) {
        const saved = await module.get(SaveProjectSpecUseCase).execute({
          projectId: p.id,
          workspaceId: p.workspaceId,
          saveRequestId: randomUUID(),
          expectedRevision: revision,
          content,
        });
        revision = BigInt(saved.specRevision!);
        await module.get(ShadowLintProducerService).processOnce();
        await waitFor(async () => {
          const report = await jobs.compareShadows(engineId, [p.id]);
          return report.counts.identical === Number(revision);
        });
        const published = (
          await pool.query(
            'SELECT * FROM project_lint_state WHERE project_id=$1',
            [p.id],
          )
        ).rows[0] as Record<string, unknown>;
        expect(published.published_engine_id).toBe('spectral-legacy-v1');
        expect(published.published_spec_revision).toBe(revision.toString());
        const report = JSON.parse(
          (
            await exec(process.execPath, [cli, '--compare', p.id], {
              env: daemonEnv,
            })
          ).stdout,
        ) as { counts: Record<string, number> };
        expect(report.counts).toEqual({
          identical: Number(revision),
          different: 0,
          notComparable: 0,
          unhealthy: 0,
        });
        expect(
          (
            await pool.query(
              'SELECT * FROM project_lint_state WHERE project_id=$1',
              [p.id],
            )
          ).rows[0],
        ).toEqual(published);
      }
      expect(Number(revision)).toBe(6);
      expect(
        (
          await pool.query(
            "SELECT count(*)::int AS count FROM lint_jobs WHERE project_id=$1 AND publication_mode='shadow'",
            [excluded.id],
          )
        ).rows[0].count,
      ).toBe(0);
      const report = await jobs.compareShadows(engineId, [p.id]);
      console.log(
        'BPCE legacy/Piscina comparison:',
        JSON.stringify({
          counts: report.counts,
          cases: Object.keys(cases),
          positions: report.comparisons.map((r) =>
            'raw' in r ? r.raw?.positions.status : null,
          ),
        }),
      );
    } finally {
      child.kill('SIGTERM');
      const force = setTimeout(() => child.kill('SIGKILL'), 5000);
      try {
        await exited;
      } finally {
        clearTimeout(force);
        await module.close();
      }
    }
  });

  it('serves project and standalone analyses exclusively through the primary Piscina daemon', async () => {
    const cli = resolve(__dirname, '../../../linter/dist/main.js');
    const exec = promisify(execFile);
    const engineId = (
      await exec(process.execPath, [cli, '--engine-id'])
    ).stdout.trim();
    const referencesUrl = pathToFileURL(
      resolve(
        __dirname,
        '../../../../packages/oas-spectral/fixtures/business-reference-cases.ts',
      ),
    ).href;
    const cases = JSON.parse(
      (
        await exec(process.execPath, [
          '--input-type=module',
          '-e',
          `import { businessReferenceCases } from ${JSON.stringify(referencesUrl)}; console.log(JSON.stringify(businessReferenceCases));`,
        ])
      ).stdout,
    ) as Record<string, string>;
    const version = await catalogue.synchronizeDirectory(
      rulesetId,
      resolve(__dirname, '../../../../packages/oas-spectral'),
      'fixtures/business-bpce/ruleset.yaml',
    );
    await catalogue.promote(rulesetId, version.id);
    const p = await project();
    const configuration = mock<ConfigurationService>({
      linterEngineId: engineId,
      s3: { bucket },
    });
    const checkJobs = new CheckJobAdapter(client, configuration);
    const primaryRevisions = new SpecRevisionAdapter(db, engineId);
    const service = new ProjectSpecRevisionService(
      primaryRevisions,
      snapshots,
      mock<AppConfigPort>(),
      versions,
      bundles,
    );
    const projects = new ProjectAdapter({ linterEngineId: engineId });
    const lint = new ProjectLintAdapter();
    const saveUseCase = new PrimarySaveProjectSpecUseCase(projects, service);
    const module = await Test.createTestingModule({
      controllers: [ProjectController, OasCheckController],
      providers: [
        CheckOasUseCase,
        GetOasCheckUseCase,
        { provide: CHECK_JOB_PORT, useValue: checkJobs },
        { provide: PrimarySaveProjectSpecUseCase, useValue: saveUseCase },
        {
          provide: GetProjectLintUseCase,
          useValue: new GetProjectLintUseCase(lint),
        },
        {
          provide: GetProjectLintDiagnosticsUseCase,
          useValue: new GetProjectLintDiagnosticsUseCase(lint),
        },
        ...[
          CreateProjectUseCase,
          ImportProjectUseCase,
          ListProjectsUseCase,
          GetProjectUseCase,
          GetProjectSpecUseCase,
          UpdateProjectUseCase,
          DeleteProjectUseCase,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    }).compile();
    const app = module.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI });
    app.useGlobalPipes(new ZodValidationPipe());
    app.use(
      (
        req: { headers: Record<string, string>; jwt?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        req.jwt = {
          role: 'workspace',
          sub: req.headers['x-workspace-id'] ?? p.workspaceId,
        };
        next();
      },
    );
    await app.init();
    const http = app.getHttpServer();
    const daemonEnv = {
      ...process.env,
      DATABASE_URL: postgres.getConnectionUri(),
      APIORA_LINTER_ENGINE_ID: engineId,
      APIORA_S3_BUCKET: bucket,
      APIORA_S3_ENDPOINT: `http://${s3.getHost()}:${s3.getMappedPort(8333)}`,
      APIORA_S3_ACCESS_KEY_ID: 'test-access',
      APIORA_S3_SECRET_ACCESS_KEY: 'test-secret-key',
      APIORA_LINTER_POLL_MS: '20',
      APIORA_LINTER_THREADS: '1',
    };
    let child: ReturnType<typeof spawn> | undefined;
    let exited: Promise<void> | undefined;
    const start = () => {
      child = spawn(process.execPath, [cli, '--consume'], {
        env: daemonEnv,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      exited = new Promise<void>((done, reject) => {
        child!.once('exit', () => done());
        child!.once('error', reject);
      });
    };
    const stop = async () => {
      if (!child) return;
      child.kill('SIGTERM');
      const timer = setTimeout(() => child?.kill('SIGKILL'), 5000);
      try {
        await exited;
      } finally {
        clearTimeout(timer);
        child = undefined;
      }
    };
    const until = async (check: () => Promise<boolean>) => {
      const end = Date.now() + 15000;
      while (!(await check())) {
        if (Date.now() > end) throw new Error('Primary daemon timed out');
        await new Promise((r) => setTimeout(r, 30));
      }
    };
    try {
      let revision = 0;
      const referenceRunner = new SpectralRunnerAdapter(
        mock<ConfigurationService>(),
        mock<RulesetCacheService>(),
      );
      const bundle = {
        bytes: await bundles.read(version),
        hash: version.bundleHash,
      };
      for (const content of Object.values(cases)) {
        const saved = await request(http)
          .put(`/v1/projects/${p.id}/spec`)
          .set('If-Match', `"${p.id}:${revision}"`)
          .send({ content, saveRequestId: randomUUID() })
          .expect(200);
        revision++;
        expect(saved.body.specRevision).toBe(String(revision));
        if (!child) {
          const pending = await request(http)
            .get(`/v1/projects/${p.id}/lint`)
            .expect(200);
          expect(pending.body.status).toBe('queued');
          start();
        }
        await until(
          async () =>
            (
              await pool.query(
                'SELECT published_spec_revision FROM project_lint_state WHERE project_id=$1',
                [p.id],
              )
            ).rows[0].published_spec_revision === String(revision),
        );
        const response = await request(http)
          .get(`/v1/projects/${p.id}/lint`)
          .expect(200);
        expect(response.body).toMatchObject({
          status: 'succeeded',
          quality: 'complete',
          stale: false,
        });
        const expected = await referenceRunner.lintContentAnalysis(content, {
          rulesetBundle: bundle,
        });
        expect(response.body).not.toHaveProperty('diagnostics');
        expect(response.body.total).toBe(expected.studio.length);
        expect(response.body.summary).toEqual(
          buildLintSummary(expected.studio),
        );
        const page = await request(http)
          .get(`/v1/projects/${p.id}/lint/diagnostics`)
          .query({ publicationId: response.body.publicationId })
          .expect(200);
        const rank = (severity: string) =>
          severity === 'error' ? 1 : severity === 'warn' ? 2 : 0;
        const ordered = expected.studio
          .map((diagnostic, index) => ({ ...diagnostic, ordinal: index + 1 }))
          .sort(
            (left, right) =>
              rank(left.severity) - rank(right.severity) ||
              left.ordinal - right.ordinal,
          );
        expect(page.body.items).toEqual(ordered.slice(0, 20));
        const job = (
          await pool.query(
            'SELECT j.* FROM lint_jobs j JOIN project_lint_state s ON s.published_job_id=j.id WHERE s.project_id=$1',
            [p.id],
          )
        ).rows[0];
        expect(job.engine_id).toBe(engineId);
        expect(job.publication_mode).toBe('primary');
        expect(job.result_raw_diagnostics).toEqual(expected.raw);
        expect(job.result_diagnostics).toEqual(expected.studio);
      }
      await stop();
      const before = (
        await pool.query(
          'SELECT * FROM project_lint_state WHERE project_id=$1',
          [p.id],
        )
      ).rows[0];
      const projectCount = (await pool.query('SELECT count(*) FROM projects'))
        .rows[0].count;
      const body = { content: cases.valid, requestId: randomUUID() };
      const ticket = (
        await request(http).post('/v1/oas/check').send(body).expect(202)
      ).body;
      expect(ticket).toMatchObject({
        status: 'queued',
        quality: null,
        result: null,
      });
      expect(
        (await request(http).post('/v1/oas/check').send(body).expect(202)).body
          .jobId,
      ).toBe(ticket.jobId);
      await request(http)
        .get(`/v1/oas/check/${ticket.jobId}`)
        .set('x-workspace-id', randomUUID())
        .expect(404);
      expect(
        (await pool.query('SELECT count(*) FROM projects')).rows[0].count,
      ).toBe(projectCount);
      start();
      await until(
        async () =>
          (await request(http).get(`/v1/oas/check/${ticket.jobId}`)).body
            .status === 'succeeded',
      );
      const result = (
        await request(http).get(`/v1/oas/check/${ticket.jobId}`).expect(200)
      ).body;
      const expected = await referenceRunner.lintContentAnalysis(cases.valid, {
        rulesetBundle: bundle,
      });
      expect(result.quality).toBe('complete');
      expect(result.result).toEqual(
        summarizeOasDiagnostics(expected.studio, rulesetId),
      );
      expect(
        (
          await pool.query(
            'SELECT * FROM project_lint_state WHERE project_id=$1',
            [p.id],
          )
        ).rows[0],
      ).toEqual(before);
      await stop();
      await pool.query(
        "UPDATE lint_jobs SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
        [ticket.jobId],
      );
      await request(http).get(`/v1/oas/check/${ticket.jobId}`).expect(410);
      await checkJobs.cleanup();
      await request(http).get(`/v1/oas/check/${ticket.jobId}`).expect(404);
      console.log(
        'Primary Piscina BPCE parity:',
        JSON.stringify({
          identical: revision,
          different: 0,
          standalone: 'complete',
          projectCountUnchanged: true,
        }),
      );
    } finally {
      await stop();
      await app.close();
    }
  });

  it('transitions an existing legacy job once without removing its historical publication', async () => {
    const version = await sync();
    await catalogue.promote(rulesetId, version.id);
    const p = await project();
    const saved = await save(p);
    const before = (
      await pool.query('SELECT * FROM project_lint_state WHERE project_id=$1', [
        p.id,
      ])
    ).rows[0];
    const engineId = 'spectral-piscina-v1:' + 'a'.repeat(64);
    const transition = new LintTransitionService(
      mock<ConfigurationService>({ linterEngineId: engineId }),
    );
    await transition.processOnce();
    await transition.processOnce();
    const rows = (
      await pool.query(
        'SELECT * FROM lint_jobs WHERE project_id=$1 ORDER BY generation',
        [p.id],
      )
    ).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0].status).toBe('superseded');
    expect(rows[1].engine_id).toBe(engineId);
    expect(rows[1].generation).toBe('2');
    const after = (
      await pool.query('SELECT * FROM project_lint_state WHERE project_id=$1', [
        p.id,
      ])
    ).rows[0];
    expect(after.diagnostics).toEqual(before.diagnostics);
    expect(after.published_generation).toBe(before.published_generation);
    expect(
      await revisions.publishLegacy(
        {
          projectId: p.id,
          lintedAt: new Date(),
          hasErrors: false,
          diagnostics,
          rulesetId,
        },
        1n,
        saved.generation,
        version.id,
      ),
    ).toBe(false);
  });

  it.each(['upload', 'interrupted', 'transaction'])(
    'keeps a failed first import invisible during %s and accepts a clean retry',
    async (failure) => {
      const version = await sync();
      await catalogue.promote(rulesetId, version.id);
      const { workspaceId } = await project();
      const denied =
        failure === 'upload'
          ? storageClient('invalid-test-signature')
          : undefined;
      const storage = new S3SpecSnapshotAdapter(denied ?? client, bucket);
      const port = new ProjectAdapter({ linterEngineId: 'spectral-legacy-v1' });
      const importer = (store: S3SpecSnapshotAdapter) => {
        const service = new ProjectSpecRevisionService(
          revisions,
          store,
          mock<AppConfigPort>(),
        );
        return new ImportProjectUseCase(
          port,
          service,
          new PrimarySaveProjectSpecUseCase(port, service),
        );
      };
      const request = {
        workspaceId,
        content:
          'openapi: 3.1.0\ninfo: {title: Import, version: "1"}\npaths: {}',
        projectType: 'rest' as const,
      };
      const upload = storage.put.bind(storage);
      let uploaded: Awaited<ReturnType<typeof upload>> | undefined;
      const put = jest
        .spyOn(storage, 'put')
        .mockImplementationOnce(async (id, content) => {
          const reference = await upload(id, content);
          uploaded = reference;
          if (failure === 'interrupted')
            throw new Error('Interrupted after durable upload');
          return reference;
        });
      if (failure === 'transaction')
        await pool.query(
          'ALTER TABLE lint_jobs ADD CONSTRAINT reject_initial_job CHECK (false)',
        );
      try {
        const attempt = importer(storage).execute(request);
        if (failure === 'interrupted') {
          await expect(attempt).rejects.toThrow(
            'Interrupted after durable upload',
          );
        } else if (failure === 'transaction') {
          await expect(attempt).rejects.toMatchObject({
            cause: { constraint: 'reject_initial_job' },
          });
        } else {
          await expect(attempt).rejects.toMatchObject({
            $metadata: { httpStatusCode: 403 },
          });
        }
        if (failure !== 'upload') {
          if (!uploaded) throw new Error('Expected an uploaded snapshot');
          expect(await snapshots.read(uploaded)).toBe(request.content);
        }
        expect(put).toHaveBeenCalledTimes(1);
        expect(
          (
            await pool.query('SELECT id FROM projects WHERE workspace_id=$1', [
              workspaceId,
            ])
          ).rowCount,
        ).toBe(1);
        expect(
          (
            await pool.query(
              'SELECT id FROM ruleset_promotions WHERE target_project_id IS NOT NULL',
            )
          ).rowCount,
        ).toBe(0);
        expect(
          (await pool.query('SELECT project_id FROM project_spec_revisions'))
            .rowCount,
        ).toBe(0);
        expect((await pool.query('SELECT id FROM lint_jobs')).rowCount).toBe(0);
      } finally {
        denied?.destroy();
        if (failure === 'transaction')
          await pool.query(
            'ALTER TABLE lint_jobs DROP CONSTRAINT reject_initial_job',
          );
      }
      const result = await importer(snapshots).execute(request);
      const current = await revisions.current(workspaceId, result.project.id);
      expect(current?.revision).toBe(1n);
      if (!current) throw new Error('Missing initial revision');
      expect(await snapshots.read(current.reference)).toBe(request.content);
      expect(
        (
          await pool.query('SELECT id FROM lint_jobs WHERE project_id=$1', [
            result.project.id,
          ])
        ).rowCount,
      ).toBe(1);
    },
  );

  it.each([
    { missingBucket: false, limit: 3, reason: 'missing' },
    { missingBucket: true, limit: 5, reason: 'unavailable' },
  ])(
    'bounds $reason legacy reads across restarts without fabricating a revision',
    async ({ missingBucket, limit, reason }) => {
      const version = await sync();
      await catalogue.promote(rulesetId, version.id);
      const target = await project();
      const storage = new S3StorageAdapter(
        client,
        missingBucket ? `unavailable-${randomUUID()}` : bucket,
      );
      const service = revisionService();
      const run = async () => {
        await pool.query(
          'UPDATE ruleset_promotions SET available_at=clock_timestamp() WHERE completed_at IS NULL',
        );
        await new PrimaryRelintService(
          versions,
          storage,
          service,
        ).processOnce();
      };
      await run();
      await run(); // Complete the parent cursor before processing its targeted retry.
      for (let attempt = 2; attempt <= limit; attempt++) await run();
      const { rows } = await pool.query(
        'SELECT read_failures,read_failure,completed_at FROM ruleset_promotions WHERE target_project_id=$1',
        [target.id],
      );
      expect(rows).toEqual([
        {
          read_failures: limit,
          read_failure: reason,
          completed_at: expect.any(Date),
        },
      ]);
      expect(await versions.claimPromotion()).toBeNull();
      expect(await revisions.current(target.workspaceId, target.id)).toBeNull();
      expect(
        (
          await pool.query('SELECT id FROM lint_jobs WHERE project_id=$1', [
            target.id,
          ])
        ).rows,
      ).toEqual([]);
    },
  );

  it('recovers a restored legacy object on the next targeted attempt', async () => {
    const version = await sync();
    await catalogue.promote(rulesetId, version.id);
    const target = await project();
    const storage = new S3StorageAdapter(client, bucket);
    const worker = new PrimaryRelintService(
      versions,
      storage,
      revisionService(),
    );
    await worker.processOnce();
    await worker.processOnce();
    await storage.writeText(
      buildProjectSpecStorageKey(target.workspaceId, target.id),
      yaml,
    );
    await pool.query(
      'UPDATE ruleset_promotions SET available_at=clock_timestamp() WHERE target_project_id=$1',
      [target.id],
    );
    const resumed = new PrimaryRelintService(
      versions,
      storage,
      revisionService(),
    );
    await resumed.processOnce();
    await resumed.processOnce();
    expect(
      (await revisions.current(target.workspaceId, target.id))?.revision,
    ).toBe(1n);
    expect(
      (
        await pool.query(
          'SELECT read_failures,read_failure FROM ruleset_promotions WHERE target_project_id=$1 AND completed_at IS NOT NULL',
          [target.id],
        )
      ).rows,
    ).toEqual([{ read_failures: 0, read_failure: null }]);
    expect(
      (
        await pool.query('SELECT id FROM lint_jobs WHERE project_id=$1', [
          target.id,
        ])
      ).rows,
    ).toHaveLength(1);
  });

  it('converts filesystem projects into primary requests and durably retries an inaccessible file', async () => {
    const version = await sync();
    await catalogue.promote(rulesetId, version.id);
    const good = await project();
    const unavailable = await project();
    const engineId = 'spectral-piscina-v1:' + 'a'.repeat(64);
    const primaryVersions = new RulesetVersionAdapter(db, engineId);
    const primaryRevisions = new SpecRevisionAdapter(db, engineId);
    const storage = mock<StoragePort>();
    storage.exists.mockResolvedValue(true);
    storage.readText.mockImplementation((key) =>
      key.includes(unavailable.id)
        ? Promise.reject(new Error('file unavailable'))
        : Promise.resolve(yaml),
    );
    const service = new ProjectSpecRevisionService(
      primaryRevisions,
      snapshots,
      mock<AppConfigPort>({ s3ProjectIds: [] }),
      primaryVersions,
      bundles,
    );
    const worker = new PrimaryRelintService(primaryVersions, storage, service);
    await worker.processOnce();
    expect(
      (await primaryRevisions.current(good.workspaceId, good.id))?.revision,
    ).toBe(1n);
    expect(
      await primaryRevisions.current(unavailable.workspaceId, unavailable.id),
    ).toBeNull();
    expect(
      (
        await pool.query(
          'SELECT engine_id FROM lint_jobs WHERE project_id=$1',
          [good.id],
        )
      ).rows,
    ).toEqual([{ engine_id: engineId }]);
    const deferred = (
      await pool.query(
        'SELECT * FROM ruleset_promotions WHERE target_project_id=$1 AND completed_at IS NULL',
        [unavailable.id],
      )
    ).rows;
    expect(deferred).toHaveLength(1);
    storage.readText.mockResolvedValue(yaml);
    // Resume the same durable page/retry after interruption, without a memory scheduler.
    const resumed = new PrimaryRelintService(primaryVersions, storage, service);
    await pool.query(
      'UPDATE ruleset_promotions SET available_at=clock_timestamp() WHERE target_project_id=$1',
      [unavailable.id],
    );
    for (let i = 0; i < 3; i++) await resumed.processOnce();
    expect(
      (await primaryRevisions.current(unavailable.workspaceId, unavailable.id))
        ?.revision,
    ).toBe(1n);
    expect(
      (
        await pool.query(
          'SELECT engine_id FROM lint_jobs WHERE project_id=$1',
          [unavailable.id],
        )
      ).rows,
    ).toEqual([{ engine_id: engineId }]);
  });

  it('initializes all three builtin versions from staged sources, preserving promotions on restart', async () => {
    await pool.query('DELETE FROM rulesets WHERE id=$1', [rulesetId]);
    const cache = join(root, 'seed-cache');
    const storage = new S3StorageAdapter(client, bucket);
    await mkdir(join(cache, 'rulesets'), { recursive: true });
    for (const preset of PLATFORM_RULESET_PRESETS)
      await writeFile(join(cache, 'rulesets', preset.entryFile), 'rules: {}\n');
    await writeFile(join(cache, 'apiora-needs-ruleset.yaml'), 'rules: {}\n');
    const config = mock<AppConfigPort>({
      rulesetPath: undefined,
    });
    const port = new RulesetAdapter();
    const cachePort = mock<RulesetCacheService>();
    cachePort.getOverlayPath.mockReturnValue(
      join(cache, 'apiora-default-ruleset.yaml'),
    );
    const lock = new PostgresStorageInitializationLock();
    const database = jest.spyOn(connection, 'getDb').mockReturnValue(db);
    const catalog = new RulesetCatalogueService(
      port,
      versions,
      bundles,
      config,
      storage,
    );
    const seed = new SeedPlatformDefaultRulesetService(
      port,
      storage,
      config,
      cachePort,
      catalog,
      lock,
    );
    await Promise.all([seed.onModuleInit(), seed.onModuleInit()]);
    const entries = await port.list();
    expect(entries).toHaveLength(3);
    for (const entry of entries) {
      expect(entry.activeVersionId).toBeTruthy();
      const active = (await versions.activeForRuleset(entry.id))!;
      await bundles.read(active);
      expect(await versions.list(entry.id)).toHaveLength(1);
    }
    const main = entries.find((e) => e.slug === 'bpce-main')!;
    await catalog.promote(main.id, main.activeVersionId!, true);
    const pointers = (
      await pool.query(
        'SELECT * FROM ruleset_active_versions ORDER BY ruleset_id',
      )
    ).rows;
    const events = (
      await pool.query('SELECT count(*)::int AS count FROM ruleset_promotions')
    ).rows;
    cachePort.ensureReady.mockRejectedValue(
      new Error('must not fetch on restart'),
    );
    await seed.onModuleInit();
    expect(
      (
        await pool.query(
          'SELECT * FROM ruleset_active_versions ORDER BY ruleset_id',
        )
      ).rows,
    ).toEqual(pointers);
    expect(
      (
        await pool.query(
          'SELECT count(*)::int AS count FROM ruleset_promotions',
        )
      ).rows,
    ).toEqual(events);
    expect((await port.findPlatformDefault())?.id).toBe(main.id);
    // A replacement pod has PostgreSQL/S3 state, but neither catalogue nor cache files.
    await rm(cache, { recursive: true, force: true });
    cachePort.ensureReady.mockClear();
    await seed.onModuleInit();
    expect(cachePort.ensureReady.mock.calls).toHaveLength(0);
    const localStorage = mock<StoragePort>();
    const getRuleset = new GetRulesetUseCase(
      port,
      localStorage,
      versions,
      bundles,
    );
    for (const entry of entries) {
      const detail = await getRuleset.execute(entry.id);
      expect(detail.activeVersionId).toBe(entry.activeVersionId);
      expect(detail.content).toContain('extends:');
    }
    expect(localStorage.readText.mock.calls).toHaveLength(0);
    database.mockRestore();
  });

  it('never lets first initialization overwrite an explicit concurrent promotion', async () => {
    const a = await sync();
    await writeFile(
      join(root, 'functions/check.mjs'),
      "export default () => [{message:'B'}];",
    );
    const b = await sync();
    await Promise.all([
      versions.activateInitial(rulesetId, a.id),
      catalogue.promote(rulesetId, b.id),
    ]);
    expect((await versions.activeForRuleset(rulesetId))?.id).toBe(b.id);
    await versions.activateInitial(rulesetId, a.id);
    expect((await versions.activeForRuleset(rulesetId))?.id).toBe(b.id);
  });

  it('rejects unready selections before persisting them for legacy and migrated projects', async () => {
    const active = await sync();
    await catalogue.promote(rulesetId, active.id);
    const unready = randomUUID();
    await pool.query(
      "INSERT INTO rulesets(id,name,slug,storage_key) VALUES ($1,'Unready','unready','unused')",
      [unready],
    );
    const port = new ProjectAdapter({ linterEngineId: 'spectral-legacy-v1' });
    for (const migrated of [false, true]) {
      const p = await project();
      if (migrated) await save(p);
      const before = (
        await pool.query('SELECT * FROM projects WHERE id=$1', [p.id])
      ).rows[0];
      await expect(
        port.update(p.workspaceId, p.id, { activeRulesetId: unready }),
      ).rejects.toThrow('Promote a stored version');
      expect(
        (await pool.query('SELECT * FROM projects WHERE id=$1', [p.id]))
          .rows[0],
      ).toEqual(before);
    }
  });

  it('keeps a new Git import unready until explicit activation, then relints and autosaves with that version', async () => {
    const active = await sync();
    await catalogue.promote(rulesetId, active.id);
    const fixture = await createLocalGitRulesetFixture();
    try {
      jest
        .mocked(gitCloneShallow)
        .mockImplementation(
          jest.requireActual<typeof spectral>('@apiora/oas-spectral')
            .gitCloneShallow,
        );
      const config = mock<AppConfigPort>();
      const storage = new S3StorageAdapter(client, bucket);
      const port = new RulesetAdapter();
      const imported = await new CreateRulesetUseCase(port, storage).execute({
        name: 'Git rules',
        description: 'Imported',
        repoUrl: fixture.repoUrl,
        ref: fixture.ref,
        entryPath: fixture.entryPath,
      });
      expect(imported.activeVersionId).toBeNull();
      const p = await project();
      await save(p);
      const projects = new ProjectAdapter({
        linterEngineId: 'spectral-legacy-v1',
      });
      await expect(
        projects.update(p.workspaceId, p.id, { activeRulesetId: imported.id }),
      ).rejects.toThrow('Promote a stored version');
      const catalog = new RulesetCatalogueService(
        port,
        versions,
        bundles,
        config,
        storage,
      );
      const candidate = await catalog.sync(imported.id);
      expect(await versions.activeForRuleset(imported.id)).toBeNull();
      await catalog.promote(imported.id, candidate.id);
      expect(
        (await port.update(imported.id, { description: 'Updated metadata' }))
          ?.activeVersionId,
      ).toBe(candidate.id);
      await projects.update(p.workspaceId, p.id, {
        activeRulesetId: imported.id,
      });
      const selected = (
        await pool.query(
          'SELECT j.ruleset_version_id FROM project_lint_state s JOIN lint_jobs j ON j.id=s.requested_job_id WHERE s.project_id=$1',
          [p.id],
        )
      ).rows[0];
      expect(selected.ruleset_version_id).toBe(candidate.id);
      const next = await save(p, 1n);
      expect(next.revision).toBe(2n);
      expect((await versions.activeForProject(p.id))?.id).toBe(candidate.id);
    } finally {
      await fixture.cleanup();
    }
  });
});
