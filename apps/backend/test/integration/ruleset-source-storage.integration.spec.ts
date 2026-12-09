import { execFile, execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { PLATFORM_RULESET_ENTRY_FILES } from '@apiora/contracts';
import { prepareRulesetBundle } from '@apiora/oas-spectral';
import {
  CreateBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { hash } from 'bcrypt';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { mock } from 'jest-mock-extended';
import * as pg from 'pg';
import { GenericContainer, Wait } from 'testcontainers';

import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { ChildProcess } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import type { StartedTestContainer } from 'testcontainers';

import * as connection from '@infrastructure/database/drizzle.client';
import { RulesetVersionAdapter } from '@infrastructure/database/ruleset-version.adapter';
import * as schema from '@infrastructure/database/schema';
import { RulesetCacheService } from '@infrastructure/lint/ruleset-cache.service';
import { PostgresStorageInitializationLock } from '@infrastructure/storage/postgres-storage-initialization-lock';
import { S3RulesetBundleAdapter } from '@infrastructure/storage/s3-ruleset-bundle.adapter';
import { S3StorageAdapter } from '@infrastructure/storage/s3-storage.adapter';
import { importRulesetFromGit } from '@modules/ruleset/domain/helpers/import-ruleset-from-source';
import { readRulesetSource } from '@modules/ruleset/domain/helpers/ruleset-source-location';
import { RulesetCatalogueService } from '@modules/ruleset/domain/services/ruleset-catalogue.service';
import { SeedPlatformDefaultRulesetService } from '@modules/ruleset/domain/services/seed-platform-default-ruleset.service';
import { CreateRulesetUseCase } from '@modules/ruleset/domain/use-cases/create-ruleset.use-case';
import { GetRulesetUseCase } from '@modules/ruleset/domain/use-cases/get-ruleset.use-case';
import { UpdateRulesetUseCase } from '@modules/ruleset/domain/use-cases/update-ruleset.use-case';
import { RulesetAdapter } from '@modules/ruleset/spi/adapters/ruleset.adapter';

import type { ConfigurationService } from '@infrastructure/config/configuration.service';

const exec = promisify(execFile);
const BUCKET = `apiora-source-validation-${randomUUID()}`;
const ENGINE_ID = execFileSync(
  process.execPath,
  [resolve(__dirname, '../../../linter/dist/main.js'), '--engine-id'],
  { encoding: 'utf8' },
).trim();
const CUSTOM_RULESET_ID = randomUUID();
const PREFIX_ID = randomUUID();
const WORKSPACE_ID = randomUUID();
const LEGACY_RULESET_ID = randomUUID();
const LEGACY_PROJECT_ID = randomUUID();
const LOGIN_PASSWORD = randomUUID();
const LOGIN_EMAIL = `source-storage-${WORKSPACE_ID}@example.test`;

describe('S3 source storage without PVC (real PostgreSQL, S3-compatible storage and Git)', () => {
  let postgres: StartedPostgreSqlContainer;
  let objectStorage: StartedTestContainer;
  let pool: pg.Pool;
  let client: S3Client;
  let storage: S3StorageAdapter;
  let root: string;
  let repository: string;
  const lock = new PostgresStorageInitializationLock();
  const caches: RulesetCacheService[] = [];
  const config = () =>
    mock<ConfigurationService>({
      rulesetPath: undefined,
      rulesetSource: {
        kind: 'repo',
        repoUrl: pathToFileURL(repository).href,
        ref: 'main',
      },
    });
  const cache = () => {
    const result = new RulesetCacheService(config(), storage, lock);
    caches.push(result);
    return result;
  };

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:16-alpine').start();
    objectStorage = await new GenericContainer('chrislusf/seaweedfs:4.52')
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
    const db = drizzle(pool, { schema });
    await migrate(db, {
      migrationsFolder: resolve(__dirname, '../../drizzle'),
    });
    jest.spyOn(connection, 'getDb').mockReturnValue(db);
    client = new S3Client({
      endpoint: `http://${objectStorage.getHost()}:${objectStorage.getMappedPort(8333)}`,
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
    await client.send(new CreateBucketCommand({ Bucket: BUCKET }));
    storage = new S3StorageAdapter(client, BUCKET);
    root = await mkdtemp(join(tmpdir(), 'apiora-source-integration-'));
    repository = join(root, 'repository');
    await mkdir(join(repository, 'rulesets'), { recursive: true });
    await writeFile(join(repository, 'rulesets/common.yaml'), 'rules: {}\n');
    for (const entry of PLATFORM_RULESET_ENTRY_FILES)
      await writeFile(
        join(repository, 'rulesets', entry),
        'extends: ./common.yaml\nrules: {}\n',
      );
    await mkdir(join(repository, 'shared'));
    await writeFile(join(repository, 'shared/root.yaml'), 'rules: {}\n');
    await writeFile(
      join(repository, 'rulesets', PLATFORM_RULESET_ENTRY_FILES[0]),
      'extends: [./common.yaml, ../shared/root.yaml]\nrules: {}\n',
    );
    await exec('git', ['init', '--initial-branch=main', repository]);
    await exec('git', ['-C', repository, 'add', '.']);
    await exec('git', [
      '-C',
      repository,
      '-c',
      'user.name=Apiora validation',
      '-c',
      'user.email=validation@example.test',
      'commit',
      '-m',
      'test: initialize synthetic source repository',
    ]);
  });

  afterAll(async () => {
    for (const item of caches) await item.release();
    jest.restoreAllMocks();
    client?.destroy();
    await pool?.end();
    await objectStorage?.stop();
    await postgres?.stop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('initializes one complete source object during concurrent cold starts', async () => {
    const publish = jest.spyOn(storage, 'writeDirectory');
    const first = cache();
    const second = cache();
    await Promise.all([first.ensureReady(), second.ensureReady()]);
    expect(publish).toHaveBeenCalledTimes(1);
    const overlay = first.getOverlayPath();
    expect(overlay).toBeDefined();
    expect(await readFile(overlay!, 'utf8')).toContain('extends:');
    publish.mockRestore();
    await first.release();
    await expect(readFile(overlay!)).rejects.toThrow();
  });

  it('restarts from S3 with the Git repository unavailable and no persistent local storage', async () => {
    await rename(repository, `${repository}-offline`);
    const restarted = cache();
    try {
      await restarted.ensureReady();
      expect(await readFile(restarted.getOverlayPath()!, 'utf8')).toContain(
        'extends:',
      );
    } finally {
      await rename(`${repository}-offline`, repository);
    }
  });

  it('runs two NestJS replicas and the real worker without PVC, then reloads persisted content after restart', async () => {
    const workerEntry = resolve(__dirname, '../../../linter/dist/main.js');
    const backendEntry = resolve(__dirname, '../../dist/src/main.js');
    const { stdout } = await exec(process.execPath, [
      workerEntry,
      '--engine-id',
    ]);
    const passwordHash = await hash(LOGIN_PASSWORD, 10);
    await pool.query(
      'insert into workspaces (id,name,slug,email,password_hash) values ($1,$2,$3,$4,$5)',
      [
        WORKSPACE_ID,
        `Source storage ${WORKSPACE_ID}`,
        `source-storage-${WORKSPACE_ID}`,
        LOGIN_EMAIL,
        passwordHash,
      ],
    );
    const forbiddenRoot = join(root, 'not-a-directory');
    await writeFile(
      forbiddenRoot,
      'This file deliberately prevents local storage writes',
    );
    const shared: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: postgres.getConnectionUri(),
      APIORA_STORAGE_ROOT: forbiddenRoot,
      APIORA_RULESET_PATH: '',
      DEFAULT_RULESET_REPO_URL: pathToFileURL(repository).href,
      DEFAULT_RULESET_REF: 'main',
      APIORA_S3_ENDPOINT: `http://${objectStorage.getHost()}:${objectStorage.getMappedPort(8333)}`,
      APIORA_S3_BUCKET: BUCKET,
      APIORA_S3_REGION: 'us-east-1',
      APIORA_S3_FORCE_PATH_STYLE: 'true',
      APIORA_S3_ACCESS_KEY_ID: 'test-access',
      APIORA_S3_SECRET_ACCESS_KEY: 'test-secret-key',
      APIORA_LINTER_ENGINE_ID: stdout.trim(),
      APIORA_LINTER_SHADOW_ENGINE_ID: '',
      APIORA_LINTER_SHADOW_PROJECT_IDS: '',
      JWT_SECRET: randomUUID() + randomUUID(),
      ADMIN_EMAIL: 'storage-admin@example.test',
      ADMIN_PASSWORD_HASH: passwordHash,
    };
    delete shared.APIORA_LINT_RULESET_VERSION_ID;
    delete shared.APIORA_LINTER_SHADOW_ENGINE_ID;
    const children: ChildProcess[] = [];
    const logs: string[] = [];
    function launch(entry: string, args: string[] = [], extra = {}) {
      const process = spawn(global.process.execPath, [entry, ...args], {
        env: { ...shared, ...extra },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      process.stdout?.on('data', (data: Buffer) => logs.push(data.toString()));
      process.stderr?.on('data', (data: Buffer) => logs.push(data.toString()));
      children.push(process);
      return process;
    }
    async function freePort() {
      const server = createServer();
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      const port = (server.address() as AddressInfo).port;
      await new Promise<void>((done) => server.close(() => done()));
      return port;
    }
    async function until<T>(
      read: () => Promise<T>,
      accept: (value: T) => boolean,
    ): Promise<T> {
      for (let attempt = 0; attempt < 200; attempt++) {
        const value = await read();
        if (accept(value)) return value;
        await delay(100);
      }
      throw new Error(
        `Timed out while starting source storage validation: ${logs.join('').slice(-6000)}`,
      );
    }
    const ports = await Promise.all([freePort(), freePort()]);
    await rename(repository, `${repository}-offline`);
    try {
      for (const port of ports)
        launch(backendEntry, [], { PORT: String(port) });
      launch(workerEntry, ['--consume']);
      for (const port of ports)
        await until(
          async () => {
            try {
              return (await fetch(`http://127.0.0.1:${port}/v1/health/ready`))
                .status;
            } catch {
              return 0;
            }
          },
          (status) => status === 200,
        );
      const base = `http://127.0.0.1:${ports[0]}/v1`;
      const login = await fetch(`${base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: LOGIN_EMAIL, password: LOGIN_PASSWORD }),
      });
      expect(login.status).toBe(200);
      const { token } = (await login.json()) as { token: string };
      const headers = {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      };
      const content =
        'openapi: 3.0.3\ninfo: { title: No PVC validation, version: 1.0.0 }\npaths: {}\n';
      const imported = await fetch(`${base}/projects/import`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ content }),
      });
      expect(imported.status).toBe(201);
      const project = (await imported.json()) as { id: string };
      await until(
        async () =>
          (
            await pool.query(
              'select status from lint_jobs where project_id=$1 order by created_at desc limit 1',
              [project.id],
            )
          ).rows[0]?.status,
        (status) => status === 'succeeded',
      );
      const spec = await fetch(`${base}/projects/${project.id}/spec`, {
        headers,
      });
      expect(((await spec.json()) as { content: string }).content).toBe(
        content,
      );
      const updatedYaml = content.replace(
        'paths: {}',
        'paths: {}\ncomponents: { schemas: { Email: { type: string, format: email } } }',
      );
      const etag = spec.headers.get('etag');
      if (!etag) throw new Error('Specification response is missing its ETag');
      const saved = await fetch(`${base}/projects/${project.id}/spec`, {
        method: 'PUT',
        headers: { ...headers, 'if-match': etag },
        body: JSON.stringify({
          content: updatedYaml,
          saveRequestId: randomUUID(),
        }),
      });
      expect(saved.status).toBe(200);
      const exported = await fetch(
        `http://127.0.0.1:${ports[1]}/v1/projects/${project.id}/spec?format=yaml`,
        {
          headers: { ...headers, accept: 'text/yaml' },
        },
      );
      expect(await exported.text()).toBe(updatedYaml);
      await until(
        async () => {
          const result = await pool.query(
            'select status from lint_jobs where project_id=$1 order by created_at desc limit 1',
            [project.id],
          );
          return result.rows[0]?.status;
        },
        (status) => status === 'succeeded',
      );
      const guidelines = await fetch(`${base}/guidelines`, { headers });
      expect(guidelines.status).toBe(200);
      expect(await readFile(forbiddenRoot, 'utf8')).toContain(
        'prevents local storage writes',
      );
      const running = children[0];
      running.kill('SIGTERM');
      await new Promise<void>((done) => running.once('exit', () => done()));
      launch(backendEntry, [], { PORT: String(ports[0]) });
      await until(
        async () => {
          try {
            return (await fetch(`${base}/health/ready`)).status;
          } catch {
            return 0;
          }
        },
        (status) => status === 200,
      );
      const reloaded = await fetch(`${base}/projects/${project.id}/spec`, {
        headers,
      });
      expect(((await reloaded.json()) as { content: string }).content).toBe(
        updatedYaml,
      );
      const lint = await fetch(`${base}/projects/${project.id}/lint`, {
        headers,
      });
      expect(((await lint.json()) as { status: string }).status).toBe(
        'succeeded',
      );
      const unavailablePort = await freePort();
      launch(backendEntry, [], {
        PORT: String(unavailablePort),
        APIORA_S3_ENDPOINT: 'http://127.0.0.1:1',
      });
      await until(
        async () => {
          try {
            return (
              await fetch(`http://127.0.0.1:${unavailablePort}/v1/health/ready`)
            ).status;
          } catch {
            return 0;
          }
        },
        (status) => status === 503,
      );
      expect(
        (await fetch(`http://127.0.0.1:${unavailablePort}/v1/health/live`))
          .status,
      ).toBe(200);
    } finally {
      for (const process of children)
        if (process.exitCode === null && process.signalCode === null)
          process.kill('SIGTERM');
      await Promise.all(
        children.map((process) =>
          process.exitCode !== null || process.signalCode !== null
            ? Promise.resolve()
            : new Promise<void>((done) => {
                process.once('exit', () => done());
                setTimeout(() => {
                  process.kill('SIGKILL');
                  done();
                }, 5000).unref();
              }),
        ),
      );
      await rename(`${repository}-offline`, repository);
    }
  });

  it('fails cold startup when Git is unavailable, cleans temporary sources, and can retry', async () => {
    const missingConfig = mock<ConfigurationService>({
      rulesetPath: undefined,
      rulesetSource: {
        kind: 'repo',
        repoUrl: pathToFileURL(join(root, 'missing-repository')).href,
        ref: 'main',
      },
    });
    const unavailable = new RulesetCacheService(missingConfig, storage, lock);
    caches.push(unavailable);
    const publish = jest.spyOn(storage, 'writeDirectory');
    await expect(unavailable.ensureReady()).rejects.toThrow();
    expect(publish).not.toHaveBeenCalled();
    expect(unavailable.getOverlayPath()).toBeUndefined();
    publish.mockRestore();
    await cp(repository, join(root, 'missing-repository'), { recursive: true });
    await Promise.all([unavailable.ensureReady(), unavailable.ensureReady()]);
    const overlay = unavailable.getOverlayPath();
    expect(overlay).toBeDefined();
    await unavailable.release();
    await expect(readFile(overlay!)).rejects.toThrow();
  });

  it('seeds three presets concurrently without changing published version identities on restart', async () => {
    const rulesets = new RulesetAdapter();
    const versions = new RulesetVersionAdapter(connection.getDb(), ENGINE_ID);
    const bundles = new S3RulesetBundleAdapter(client, BUCKET);
    const settings = config();
    const catalogue = new RulesetCatalogueService(
      rulesets,
      versions,
      bundles,
      settings,
      storage,
    );
    const createSeeder = () =>
      new SeedPlatformDefaultRulesetService(
        rulesets,
        storage,
        settings,
        cache(),
        catalogue,
        lock,
      );
    await Promise.all([
      createSeeder().onModuleInit(),
      createSeeder().onModuleInit(),
    ]);
    const before = await pool.query(
      'select id, ruleset_id, bundle_hash, bundle_key from ruleset_versions order by id',
    );
    expect(before.rows).toHaveLength(3);
    await createSeeder().onModuleInit();
    const after = await pool.query(
      'select id, ruleset_id, bundle_hash, bundle_key from ruleset_versions order by id',
    );
    expect(after.rows).toEqual(before.rows);
    for (const row of await rulesets.list()) {
      const active = await versions.activeForRuleset(row.id);
      expect(active).not.toBeNull();
      await expect(bundles.read(active!)).resolves.toBeDefined();
    }
  });

  it('retains custom imported sources and relative dependencies after temporary clones are removed', async () => {
    const imported = await importRulesetFromGit({
      rulesetId: CUSTOM_RULESET_ID,
      storage,
      git: {
        repoUrl: pathToFileURL(repository).href,
        ref: 'main',
        entryPath: `rulesets/${PLATFORM_RULESET_ENTRY_FILES[0]}`,
      },
    });
    await imported.finalizeStorage();
    expect(await readRulesetSource(storage, imported.storageKey)).toContain(
      './common.yaml',
    );
    const prefix = imported.storageKey.split('/').slice(0, 5).join('/');
    await storage.withDirectory(prefix, async (directory) => {
      const bundle = await prepareRulesetBundle(
        directory,
        `rulesets/${PLATFORM_RULESET_ENTRY_FILES[0]}`,
      );
      expect(bundle.hash).toMatch(/^[a-f0-9]{64}$/);
    });
    await imported.rollbackStorage();
    // Finalized sources cannot be removed by a late rollback.
    expect(await readRulesetSource(storage, imported.storageKey)).toContain(
      './common.yaml',
    );
    const canceled = await importRulesetFromGit({
      rulesetId: CUSTOM_RULESET_ID,
      storage,
      git: {
        repoUrl: pathToFileURL(repository).href,
        ref: 'main',
        entryPath: `rulesets/${PLATFORM_RULESET_ENTRY_FILES[0]}`,
      },
    });
    await canceled.rollbackStorage();
    await expect(
      readRulesetSource(storage, canceled.storageKey),
    ).rejects.toThrow();
    expect(await readRulesetSource(storage, imported.storageKey)).toContain(
      './common.yaml',
    );
  });

  it('does not expose failed source publication and permits safe retry', async () => {
    const write = jest
      .spyOn(storage, 'writeText')
      .mockRejectedValueOnce(new Error('Interrupted upload'));
    const prefix = `rulesets/sources/default/retry-${PREFIX_ID}`;
    await expect(
      storage.writeDirectory(prefix, join(repository, 'rulesets')),
    ).rejects.toThrow('Interrupted');
    expect(await storage.exists(`${prefix}/.apiora-source.json`)).toBe(false);
    write.mockRestore();
    await storage.writeDirectory(prefix, join(repository, 'rulesets'));
    await storage.withDirectory(prefix, async (directory) => {
      expect(await readFile(join(directory, 'common.yaml'), 'utf8')).toBe(
        'rules: {}\n',
      );
    });
  });

  it('rejects partial or corrupted archives instead of treating them as valid sources', async () => {
    const prefix = `rulesets/sources/default/partial-${PREFIX_ID}`;
    await client.send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: `storage/${prefix}/.apiora-source.json`,
        Body: '{"format":1,"files":[{"path":"main.yaml","bytes":"","size":4,"sha256":"invalid"}]}',
      }),
    );
    await expect(
      storage.withDirectory(prefix, () => Promise.resolve()),
    ).rejects.toThrow('integrity');
  });

  it('updates custom Git sources atomically, supports candidate sync and preserves published defaults', async () => {
    const rulesets = new RulesetAdapter();
    const versions = new RulesetVersionAdapter(connection.getDb(), ENGINE_ID);
    const bundles = new S3RulesetBundleAdapter(client, BUCKET);
    const settings = config();
    const before = await pool.query(
      'select id,bundle_hash,bundle_key from ruleset_versions order by id',
    );
    const created = await new CreateRulesetUseCase(rulesets, storage).execute({
      name: 'S3 custom source validation',
      description: 'Synthetic Git source for S3 persistence validation',
      repoUrl: pathToFileURL(repository).href,
      ref: 'main',
      entryPath: `rulesets/${PLATFORM_RULESET_ENTRY_FILES[0]}`,
    });
    const get = new GetRulesetUseCase(rulesets, storage, versions, bundles);
    expect((await get.execute(created.id)).content).toBe(created.content);
    const update = new UpdateRulesetUseCase(rulesets, storage);
    const renamed = await update.execute(created.id, {
      name: 'Renamed S3 custom source',
    });
    expect(renamed.content).toBe(created.content);
    await writeFile(
      join(repository, 'rulesets', PLATFORM_RULESET_ENTRY_FILES[0]),
      '# Updated candidate\nextends: [./common.yaml, ../shared/root.yaml]\nrules: {}\n',
    );
    await exec('git', ['-C', repository, 'add', '.']);
    await exec('git', [
      '-C',
      repository,
      '-c',
      'user.name=Apiora validation',
      '-c',
      'user.email=validation@example.test',
      'commit',
      '-m',
      'test: update synthetic source',
    ]);
    const updated = await update.execute(created.id, { ref: 'main' });
    expect(updated.storageKey).not.toBe(created.storageKey);
    expect((await get.execute(created.id)).content).toContain(
      '# Updated candidate',
    );
    expect(await readRulesetSource(storage, created.storageKey)).toBe(
      created.content,
    );
    const catalogue = new RulesetCatalogueService(
      rulesets,
      versions,
      bundles,
      settings,
      storage,
    );
    const candidate = await catalogue.sync(created.id);
    await expect(bundles.read(candidate)).resolves.toBeDefined();
    expect(await versions.activeForRuleset(created.id)).toBeNull();
    expect(
      (
        await pool.query(
          'select id,bundle_hash,bundle_key from ruleset_versions where ruleset_id <> $1 order by id',
          [created.id],
        )
      ).rows,
    ).toEqual(before.rows);
    const publish = jest.spyOn(storage, 'writeDirectory');
    const failure = jest
      .spyOn(rulesets, 'update')
      .mockRejectedValueOnce(new Error('SQL update failed'));
    await expect(update.execute(created.id, { ref: 'main' })).rejects.toThrow(
      'SQL update failed',
    );
    const rejectedPrefix = publish.mock.calls[0][0];
    expect(await storage.exists(`${rejectedPrefix}/.apiora-source.json`)).toBe(
      false,
    );
    expect(await readRulesetSource(storage, updated.storageKey)).toBe(
      updated.content,
    );
    failure.mockRestore();
    publish.mockRestore();
  });

  it('preserves legacy text objects while directory deletion remains scoped', async () => {
    const prefix = `w/${PREFIX_ID}/projects/${CUSTOM_RULESET_ID}`;
    const neighbor = `${prefix}-neighbor/spec.yaml`;
    await storage.writeText(`${prefix}/spec.yaml`, 'openapi: 3.0.3');
    await storage.writeText(neighbor, 'untouched');
    expect(await storage.readText(`${prefix}/spec.yaml`)).toBe(
      'openapi: 3.0.3',
    );
    await storage.deletePrefix(prefix);
    expect(await storage.exists(`${prefix}/spec.yaml`)).toBe(false);
    expect(await storage.readText(neighbor)).toBe('untouched');
  });
  it('inventories and optionally copies legacy user data without migrating defaults or deleting PVC files', async () => {
    const backup = join(root, 'legacy-pvc-backup');
    const catalogPrefix = `catalog/rulesets-global/${LEGACY_RULESET_ID}`;
    await mkdir(join(backup, catalogPrefix), { recursive: true });
    await cp(repository, join(backup, catalogPrefix), { recursive: true });
    const storageKey = `${catalogPrefix}/rulesets/${PLATFORM_RULESET_ENTRY_FILES[0]}`;
    const rulesets = new RulesetAdapter();
    await rulesets.insert({
      id: LEGACY_RULESET_ID,
      name: 'Legacy source validation',
      slug: `legacy-source-${LEGACY_RULESET_ID}`,
      description: 'Synthetic pre-S3 source',
      source: 'uploaded',
      isPlatformDefault: false,
      storageKey,
    });
    await pool.query(
      'insert into projects(id,workspace_id,title,slug) values ($1,$2,$3,$4)',
      [
        LEGACY_PROJECT_ID,
        WORKSPACE_ID,
        'Legacy project validation',
        `legacy-${LEGACY_PROJECT_ID}`,
      ],
    );
    const projectKey = `w/${WORKSPACE_ID}/projects/${LEGACY_PROJECT_ID}/spec.yaml`;
    await mkdir(
      join(backup, `w/${WORKSPACE_ID}/projects/${LEGACY_PROJECT_ID}`),
      { recursive: true },
    );
    const spec =
      'openapi: 3.0.3\ninfo: { title: Legacy project, version: 1.0.0 }\npaths: {}\n';
    await writeFile(join(backup, projectKey), spec);
    const script = resolve(
      __dirname,
      '../../../../scripts/storage-pvc-inventory.mjs',
    );
    const env = {
      ...process.env,
      DATABASE_URL: postgres.getConnectionUri(),
      APIORA_S3_ENDPOINT: `http://${objectStorage.getHost()}:${objectStorage.getMappedPort(8333)}`,
      APIORA_S3_BUCKET: BUCKET,
      APIORA_S3_REGION: 'us-east-1',
      APIORA_S3_ACCESS_KEY_ID: 'test-access',
      APIORA_S3_SECRET_ACCESS_KEY: 'test-secret-key',
    };
    const dryRun = await exec(
      process.execPath,
      [script, '--storage-root', backup],
      { env },
    );
    expect(JSON.parse(dryRun.stdout).mode).toBe('inventory-only');
    expect(await storage.exists(projectKey)).toBe(false);
    await exec(
      process.execPath,
      [script, '--storage-root', backup, '--publish-nondefault'],
      { env },
    );
    expect(await storage.readText(projectKey)).toBe(spec);
    expect(await readFile(join(backup, projectKey), 'utf8')).toBe(spec);
    const versions = new RulesetVersionAdapter(connection.getDb(), ENGINE_ID);
    const bundles = new S3RulesetBundleAdapter(client, BUCKET);
    const get = new GetRulesetUseCase(rulesets, storage, versions, bundles);
    expect((await get.execute(LEGACY_RULESET_ID)).content).toContain(
      '# Updated candidate',
    );
    const catalogue = new RulesetCatalogueService(
      rulesets,
      versions,
      bundles,
      config(),
      storage,
    );
    await expect(catalogue.sync(LEGACY_RULESET_ID)).resolves.toBeDefined();
    const repeat = await exec(
      process.execPath,
      [script, '--storage-root', backup, '--publish-nondefault'],
      { env },
    );
    expect(JSON.parse(repeat.stdout).failures).toEqual([]);
    await writeFile(join(backup, projectKey), 'Conflicting local content');
    await expect(
      exec(
        process.execPath,
        [script, '--storage-root', backup, '--publish-nondefault'],
        { env },
      ),
    ).rejects.toThrow();
    expect(await storage.readText(projectKey)).toBe(spec);
  });
});
