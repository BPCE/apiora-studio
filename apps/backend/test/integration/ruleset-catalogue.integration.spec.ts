/* eslint-disable max-lines -- Keep catalogue and recovery scenarios on the same isolated PostgreSQL/S3 setup. */
import { randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { filterStudioLintDiagnostics } from '@apiora/oas-diagnostics';
import { gitCloneShallow, lintOpenApiContent } from '@apiora/oas-spectral';
import {
  CreateBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { mock } from 'jest-mock-extended';
import * as pg from 'pg';
import { GenericContainer, Wait } from 'testcontainers';

import type * as spectral from '@apiora/oas-spectral';
import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { StoragePort } from '@shared/ports/storage.port';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedTestContainer } from 'testcontainers';

import * as connection from '@infrastructure/database/drizzle.client';
import { LintJobAdapter } from '@infrastructure/database/lint-job.adapter';
import { RulesetVersionAdapter } from '@infrastructure/database/ruleset-version.adapter';
import * as schema from '@infrastructure/database/schema';
import { SpecRevisionAdapter } from '@infrastructure/database/spec-revision.adapter';
import { SpectralRunnerAdapter } from '@infrastructure/lint/spectral-runner.adapter';
import { S3RulesetBundleAdapter } from '@infrastructure/storage/s3-ruleset-bundle.adapter';
import { S3SpecSnapshotAdapter } from '@infrastructure/storage/s3-spec-snapshot.adapter';
import { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';
import { RulesetRelintService } from '@modules/project/domain/services/ruleset-relint.service';
import { GetProjectSpecUseCase } from '@modules/project/domain/use-cases/get-project-spec.use-case';
import { RunProjectLintUseCase } from '@modules/project/domain/use-cases/run-project-lint.use-case';
import { SaveProjectSpecUseCase } from '@modules/project/domain/use-cases/save-project-spec.use-case';
import { ProjectAdapter } from '@modules/project/spi/adapters/project.adapter';
import { ProjectLintAdapter } from '@modules/project/spi/adapters/project-lint.adapter';
import { RulesetCatalogueService } from '@modules/ruleset/domain/services/ruleset-catalogue.service';

import type { ConfigurationService } from '@infrastructure/config/configuration.service';
import type { RulesetCacheService } from '@infrastructure/lint/ruleset-cache.service';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';
import type { ProjectLintSchedulerService } from '@modules/project/domain/services/project-lint-scheduler.service';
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
    client = new S3Client({
      endpoint: `http://${s3.getHost()}:${s3.getMappedPort(8333)}`,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: 'test-access',
        secretAccessKey: 'test-secret-key',
      },
      maxAttempts: 1,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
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
    versions = new RulesetVersionAdapter(db);
    bundles = new S3RulesetBundleAdapter(client, bucket);
    snapshots = new S3SpecSnapshotAdapter(client, bucket);
    revisions = new SpecRevisionAdapter(db);
    jobs = new LintJobAdapter(db);
    catalogue = new RulesetCatalogueService(
      mock<RulesetPort>(),
      versions,
      bundles,
      mock<AppConfigPort>(),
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
      new ProjectAdapter(),
      new ProjectLintAdapter(),
      storage,
      new SpectralRunnerAdapter(
        mock<ConfigurationService>(),
        mock<RulesetCacheService>(),
      ),
      mock<RulesetPort>(),
      mock<AppConfigPort>({ storageRoot: root }),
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
      new ProjectAdapter().update(p.workspaceId, p.id, {
        activeRulesetId: otherId,
      }),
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
    await new ProjectAdapter().update(p.workspaceId, p.id, {
      activeRulesetId: null,
    });
    expect((await versions.activeForProject(p.id))!.id).toBe(b.id);
    const event = (
      await pool.query(
        "SELECT * FROM ruleset_promotions WHERE ruleset_id=$1 AND reason='promotion' ORDER BY created_at DESC LIMIT 1",
        [otherId],
      )
    ).rows[0];
    expect(event.include_implicit).toBe(true);
    const created = await new ProjectAdapter().create({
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
      new ProjectAdapter(),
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
      storageRoot: root,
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
      new ProjectAdapter(),
      storage,
      service,
    ).execute(legacy.workspaceId, legacy.id);
    expect(spec.etag).toBeUndefined();
    await expect(
      new SaveProjectSpecUseCase(
        new ProjectAdapter(),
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
});
