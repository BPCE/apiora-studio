import { createServer, request as httpRequest } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import {
  S3Client,
  CreateBucketCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { GenericContainer, Wait } from "testcontainers";
import type { StartedTestContainer } from "testcontainers";
import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { prepareRulesetBundle } from "@apiora/oas-spectral";
import { objectHash, putImmutableObject } from "@apiora/lint-storage";
import { readConfig, readConsumerConfig } from "../src/config.js";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  LintJobAdapter,
  LINT_PROTOCOL_VERSION,
  STUDIO_POLICY_ID,
} from "@apiora/lint-persistence";
import * as databaseSchema from "@apiora/lint-persistence/schema";
import { businessReferenceCases } from "../../../packages/oas-spectral/fixtures/business-reference-cases.js";
import { lintOpenApiContent } from "@apiora/oas-spectral";
import { filterStudioLintDiagnostics } from "@apiora/oas-diagnostics";
import { Piscina } from "piscina";
import type * as ConsumerModule from "../src/consumer.js";
import type * as EngineModule from "../src/engine.js";
import type * as LinterModule from "../src/linter.js";
import type { Linter as LinterType } from "../src/linter.js";
import type { LintRequest, LintResult } from "../src/model.js";

// Load the compiled distribution while checking its API against source types.
const { ShadowConsumer } = (await import(
  new URL("../dist/consumer.js", import.meta.url).href
)) as typeof ConsumerModule;
const { ENGINE_ID } = (await import(
  new URL("../dist/engine.js", import.meta.url).href
)) as typeof EngineModule;
const {
  Linter,
  LinterBusyError,
  LinterClosedError,
  LinterTimeoutError,
  LinterExecutionError,
  LinterFatalError,
} = (await import(
  new URL("../dist/linter.js", import.meta.url).href
)) as typeof LinterModule;

let s3: StartedTestContainer;
let client: S3Client;
let root: string;
let env: NodeJS.ProcessEnv;
const instances: LinterType[] = [];

async function create(overrides: NodeJS.ProcessEnv = {}) {
  const instance = await Linter.create(readConfig({ ...env, ...overrides }));
  instances.push(instance);
  return instance;
}

async function request(
  code = '() => [{message:"immutable"}]',
): Promise<LintRequest> {
  await writeFile(
    join(root, "ruleset.yaml"),
    "extends: ./custom.mjs\nrules: {}\n",
  );
  await writeFile(
    join(root, "custom.mjs"),
    `export default {rules:{test:{given:'$',then:{function:${code}}}}};`,
  );
  const bundle = await prepareRulesetBundle(root, "ruleset.yaml");
  const snapshot = Buffer.from(
    'openapi: 3.0.3\ninfo: {title: "Café 🦉", version: 1.0.0}\npaths: {}\n',
  );
  return {
    snapshot: await putImmutableObject(
      client,
      env.APIORA_S3_BUCKET!,
      `snapshots/${objectHash(snapshot)}.yaml`,
      snapshot,
      "application/yaml",
    ),
    bundle: await putImmutableObject(
      client,
      env.APIORA_S3_BUCKET!,
      `rulesets/${bundle.hash}.json`,
      bundle.bytes,
      "application/json",
    ),
    bundleHash: bundle.hash,
  };
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "apiora-linter-s3-"));
  s3 = await new GenericContainer("chrislusf/seaweedfs:4.52")
    .withCommand(["mini", "-dir=/data"])
    .withEnvironment({
      AWS_ACCESS_KEY_ID: "test-access",
      AWS_SECRET_ACCESS_KEY: "test-secret-key",
    })
    .withExposedPorts(8333)
    .withWaitStrategy(Wait.forHttp("/healthz", 8333))
    .start();
  env = {
    APIORA_S3_BUCKET: `linter-${randomUUID()}`,
    APIORA_S3_ENDPOINT: `http://${s3.getHost()}:${s3.getMappedPort(8333)}`,
    APIORA_S3_ACCESS_KEY_ID: "test-access",
    APIORA_S3_SECRET_ACCESS_KEY: "test-secret-key",
  };
  client = new S3Client(readConfig(env).s3);
  await client.send(new CreateBucketCommand({ Bucket: env.APIORA_S3_BUCKET }));
}, 60000);

afterAll(async () => {
  await Promise.all(instances.map((i) => i.close()));
  client?.destroy();
  await s3?.stop();
  if (root) await rm(root, { recursive: true, force: true });
}, 30000);

it("executes verified immutable S3 inputs, persists threads and recycles them between tasks", async () => {
  const app = await create({ APIORA_LINTER_RECYCLE_TASKS: "2" });
  const input = await request();
  const a = await app.run(input),
    b = await app.run(input),
    c = await app.run(input);
  expect(a.quality).toBe("complete");
  expect(a.raw[0]?.message).toBe("immutable");
  expect(a.threadId).toBeGreaterThan(0);
  expect(b.threadId).toBe(a.threadId);
  expect(b.cacheHit).toBe(true);
  expect(c.threadId).not.toBe(b.threadId);
  expect(c.cacheHit).toBe(false);
});

it("rejects absent, corrupted and oversized S3 inputs", async () => {
  const app = await create();
  const input = await request();
  await expect(
    app.run({ ...input, snapshot: { ...input.snapshot, key: "absent.yaml" } }),
  ).rejects.toThrow();
  await expect(
    app.run({
      ...input,
      snapshot: { ...input.snapshot, byteLength: 99999999 },
    }),
  ).rejects.toThrow(/size/);
  const brokenKey = `corrupt-${randomUUID()}`;
  await client.send(
    new PutObjectCommand({
      Bucket: env.APIORA_S3_BUCKET,
      Key: brokenKey,
      Body: "corrupt",
    }),
  );
  await expect(
    app.run({ ...input, snapshot: { ...input.snapshot, key: brokenKey } }),
  ).rejects.toThrow(/SHA-256|size/);
});

it("bounds admissions before S3 I/O and drains accepted work on shutdown", async () => {
  const app = await create({ APIORA_LINTER_MAX_QUEUE: "1" });
  const input = await request(
    '() => { const end=Date.now()+200; while(Date.now()<end) {} return [{message:"done"}]; }',
  );
  const first = app.run(input),
    second = app.run(input);
  await expect(app.run(input)).rejects.toBeInstanceOf(LinterBusyError);
  const closing = app.close();
  await expect(app.run(input)).rejects.toBeInstanceOf(LinterClosedError);
  expect((await first).raw[0]?.message).toBe("done");
  expect((await second).raw[0]?.message).toBe("done");
  await closing;
});

it("really interrupts a timed-out worker and recovers for a subsequent request", async () => {
  const app = await create({ APIORA_LINTER_TASK_TIMEOUT_MS: "1500" });
  const hanging = await request("() => { while(true) {} }");
  await expect(app.run(hanging)).rejects.toBeInstanceOf(LinterTimeoutError);
  expect((await app.run(await request())).raw[0]?.message).toBe("immutable");
}, 10000);

it("replaces an OOM worker and can execute the next contract", async () => {
  const app = await create({ APIORA_LINTER_WORKER_HEAP_MB: "64" });
  const input = await request(
    "() => { const allocations=[]; while(true) allocations.push(new Array(100000).fill('heap')); }",
  );
  await expect(app.run(input)).rejects.toMatchObject({
    cause: { code: "ERR_WORKER_OUT_OF_MEMORY" },
  });
  expect((await app.run(await request())).raw[0]?.message).toBe("immutable");
}, 15000);

it("bounds shutdown even for a CPU loop", async () => {
  const app = await create({ APIORA_LINTER_SHUTDOWN_MS: "100" });
  const work = app.run(await request("() => { while(true) {} }"));
  const rejected = expect(work).rejects.toBeInstanceOf(LinterClosedError);
  await new Promise((done) => setTimeout(done, 500));
  await app.close();
  await rejected;
}, 10000);

it("runs the compiled CLI independently of the backend and handles SIGTERM", async () => {
  const cli = resolve(
    process.env.APIORA_LINTER_TEST_DEPLOY_DIR ?? ".",
    "dist/main.js",
  );
  const path = join(root, "request.json");
  await writeFile(path, JSON.stringify(await request()));
  const { stdout } = await promisify(execFile)(process.execPath, [cli, path], {
    env: { ...process.env, ...env },
    timeout: 10000,
  });
  expect(JSON.parse(stdout).raw[0]?.message).toBe("immutable");
  expect(JSON.parse(stdout).threadId).toBeGreaterThan(0);
  expect(JSON.parse(stdout).engineId).toBe(ENGINE_ID);
  await writeFile(
    path,
    JSON.stringify(await request("() => { while(true) {} }")),
  );
  const child = spawn(process.execPath, [cli, path], {
    env: { ...process.env, ...env, APIORA_LINTER_SHUTDOWN_MS: "100" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = new Promise<number | null>((done, reject) => {
    child.on("exit", done);
    child.on("error", reject);
  });
  // Allow bootstrap to register the signal handlers before interrupting real work.
  await new Promise((done) => setTimeout(done, 1500));
  child.kill("SIGTERM");
  expect(await exited).toBe(1);
}, 15000);

it("distinguishes degraded rule execution from technical failures", async () => {
  const app = await create();
  const broken = await request("() => { throw new Error('rule exploded'); }");
  const result = await app.run(broken);
  expect(result.quality).toBe("degraded");
  const cliRequest = join(root, "degraded-request.json");
  await writeFile(cliRequest, JSON.stringify(broken));
  await promisify(execFile)(
    process.execPath,
    [resolve("dist/main.js"), cliRequest],
    {
      env: { ...process.env, ...env },
      timeout: 10000,
    },
  ).then(
    () => {
      throw new Error("Expected degraded CLI exit");
    },
    (error: unknown) => {
      const failure = error as { code: number; stdout: string };
      expect(failure.code).toBe(2);
      expect(JSON.parse(failure.stdout).quality).toBe("degraded");
    },
  );
  expect(result.raw.some((d) => d.code === "spectral-ruleset-runtime")).toBe(
    true,
  );
  await expect(
    app.run({ ...broken, bundleHash: "0".repeat(64) }),
  ).rejects.toMatchObject({ quality: "failed" });
  await expect(
    app.run({
      ...broken,
      snapshot: { ...broken.snapshot, key: "absent-quality.yaml" },
    }),
  ).rejects.toBeInstanceOf(LinterExecutionError);
});

it.each(["close", "create"] as const)(
  "fails explicitly and permanently when pool recycling fails during %s",
  async (phase) => {
    const app = await create({ APIORA_LINTER_RECYCLE_TASKS: "1" });
    const input = await request();
    const cause = new Error("injected recycling failure");
    const spy =
      phase === "close"
        ? vi.spyOn(Piscina.prototype, "close").mockRejectedValueOnce(cause)
        : vi
            .spyOn(app as unknown as { makePool(): never }, "makePool")
            .mockImplementationOnce(() => {
              throw cause;
            });
    try {
      await expect(app.run(input)).rejects.toBeInstanceOf(LinterFatalError);
      expect(app.fatalError).toMatchObject({ quality: "failed", cause });
      await expect(app.run(input)).rejects.toBe(app.fatalError);
    } finally {
      spy.mockRestore();
      await app.close();
    }
  },
);

describe("PostgreSQL shadow consumer with real S3 and Piscina", () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: Pool;
  let queue: LintJobAdapter;
  const consumers: InstanceType<typeof ShadowConsumer>[] = [];
  const compat = {
    publicationMode: "shadow",
    protocolVersion: LINT_PROTOCOL_VERSION,
    policyId: STUDIO_POLICY_ID,
  } as const;
  const legacy = [
    {
      code: "legacy",
      severity: "error" as const,
      path: "#",
      message: "Visible complete legacy diagnostics",
    },
  ];

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer("postgres:16-alpine")
      .withDatabase("shadow_linter_test")
      .start();
    pool = new Pool({
      connectionString: postgres.getConnectionUri(),
      max: 12,
      statement_timeout: 5000,
    });
    const db = drizzle(pool, { schema: databaseSchema });
    await migrate(db, { migrationsFolder: resolve("../backend/drizzle") });
    queue = new LintJobAdapter(db);
  }, 60000);

  afterAll(async () => {
    await Promise.all(consumers.map((c) => c.close()));
    await pool?.end();
    await postgres?.stop();
  }, 30000);

  beforeEach(async () => {
    await pool.query("TRUNCATE workspaces, rulesets CASCADE");
  });
  const config = (overrides: NodeJS.ProcessEnv = {}) =>
    readConsumerConfig({
      ...env,
      DATABASE_URL: postgres.getConnectionUri(),
      APIORA_LINTER_SHADOW_ENGINE_ID: ENGINE_ID,
      APIORA_LINTER_LEASE_MS: "500",
      APIORA_LINTER_POLL_MS: "10",
      APIORA_LINTER_BACKOFF_MS: "20",
      APIORA_LINTER_MAX_BACKOFF_MS: "80",
      ...overrides,
    });
  async function consumer(
    overrides: NodeJS.ProcessEnv = {},
    appOverrides: NodeJS.ProcessEnv = {},
    mode: "primary" | "shadow" = "shadow",
  ) {
    const app = await create(appOverrides);
    const instance = new ShadowConsumer(queue, app, config(overrides), 1, mode);
    consumers.push(instance);
    return { app, instance };
  }
  async function seed(
    input?: LintRequest,
    publish = true,
    sourceEngine = "spectral-legacy-v1",
  ) {
    input ??= await request();
    const workspaceId = randomUUID(),
      projectId = randomUUID(),
      rulesetId = randomUUID(),
      versionId = randomUUID();
    await pool.query(
      `INSERT INTO workspaces(id,name,slug,email,password_hash) VALUES ($1,$3,$3,$2,'unused')`,
      [workspaceId, `${workspaceId}@example.test`, workspaceId],
    );
    await pool.query(
      `INSERT INTO rulesets(id,name,slug,storage_key) VALUES ($1,'Business',$2,'unused')`,
      [rulesetId, rulesetId],
    );
    await pool.query(
      `INSERT INTO projects(id,workspace_id,title,slug,spec_revision,active_ruleset_id) VALUES ($1,$2,'Test','test',1,$3)`,
      [projectId, workspaceId, rulesetId],
    );
    const b = input.bundle,
      r = input.snapshot;
    await pool.query(
      `INSERT INTO ruleset_versions(id,ruleset_id,bundle_hash,bundle_bucket,bundle_key,bundle_version_id,bundle_content_hash,bundle_bytes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        versionId,
        rulesetId,
        input.bundleHash,
        b.bucket,
        b.key,
        b.versionId,
        b.contentHash,
        b.byteLength,
      ],
    );
    await pool.query(
      `INSERT INTO ruleset_active_versions(ruleset_id,version_id) VALUES ($1,$2)`,
      [rulesetId, versionId],
    );
    await pool.query(
      `INSERT INTO project_spec_revisions(project_id,revision,content_hash,snapshot_bucket,snapshot_key,snapshot_version_id,snapshot_bytes) VALUES ($1,1,$2,$3,$4,$5,$6)`,
      [projectId, r.contentHash, r.bucket, r.key, r.versionId, r.byteLength],
    );
    const source = await queue.request({
      projectId,
      requestId: randomUUID(),
      specRevision: 1n,
      rulesetVersionId: versionId,
      engineId: sourceEngine,
      policyId: STUDIO_POLICY_ID,
    });
    const shadow = (await queue.requestShadow(source.id, ENGINE_ID))!;
    if (publish) {
      const claimed = (await queue.claim(
        "legacy",
        "spectral-legacy-v1",
        30000,
      ))!;
      expect(await queue.publish(claimed.id, claimed.leaseToken, legacy)).toBe(
        true,
      );
    }
    return { input, source, shadow, projectId, versionId, workspaceId };
  }
  const state = async (id: string) =>
    (
      await pool.query("SELECT * FROM project_lint_state WHERE project_id=$1", [
        id,
      ])
    ).rows[0] as Record<string, unknown>;
  const job = async (id: string) =>
    (await pool.query("SELECT * FROM lint_jobs WHERE id=$1", [id]))
      .rows[0] as Record<string, unknown>;
  async function until(check: () => Promise<boolean>, timeout = 10000) {
    const end = Date.now() + timeout;
    while (!(await check())) {
      if (Date.now() > end)
        throw new Error("Timed out waiting for PostgreSQL state");
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  it("publishes a complete primary analysis from Piscina and never consumes its shadow", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const { instance } = await consumer({}, {}, "primary");
    expect(await instance.processOnce()).toBe(true);
    expect(await job(s.source.id)).toMatchObject({
      status: "succeeded",
      result_quality: "complete",
    });
    expect(await state(s.projectId)).toMatchObject({
      published_job_id: s.source.id,
      published_engine_id: ENGINE_ID,
      published_spec_revision: "1",
      published_generation: "1",
    });
    expect(await job(s.shadow.id)).toMatchObject({
      status: "queued",
      attempt_count: 0,
    });
    expect(await instance.processOnce()).toBe(false);
  });

  it("drains two overlapping primary analyses with independent leases in one pool", async () => {
    const input = await request(`() => {
      const started = performance.timeOrigin + performance.now();
      const deadline = performance.now() + 3000;
      while (performance.now() < deadline) {}
      return [{ message: started + ":" + (performance.timeOrigin + performance.now()) }];
    }`);
    const first = await seed(input, false, ENGINE_ID);
    const second = await seed(input, false, ENGINE_ID);
    const app = await create({ APIORA_LINTER_THREADS: "2" });
    const instance = new ShadowConsumer(
      queue,
      app,
      config({ APIORA_LINTER_LEASE_MS: "2000" }),
      2,
      "primary",
    );
    consumers.push(instance);
    const renew = vi.spyOn(queue, "renew");
    const claim = vi.spyOn(queue, "claim");
    const executions: LintResult[] = [];
    const run = app.run.bind(app);
    const execution = vi
      .spyOn(app, "run")
      .mockImplementation(async (...args) => {
        const result = await run(...args);
        executions.push(result);
        return result;
      });
    const running = instance.run();

    try {
      await until(async () =>
        [first.source.id, second.source.id].every((id) =>
          renew.mock.calls.some(([jobId]) => jobId === id),
        ),
      );
      const attempts = await Promise.all([
        job(first.source.id),
        job(second.source.id),
      ]);
      expect(attempts.map((attempt) => attempt.status)).toEqual([
        "running",
        "running",
      ]);
      expect(new Set(attempts.map((attempt) => attempt.lease_token)).size).toBe(
        2,
      );
      expect(await instance.processOnce()).toBe(false);

      // Stop claims while both analyses are still running, then drain and publish both.
      await instance.close();
      await running;
      expect(claim).toHaveBeenCalledTimes(2);
      expect(executions).toHaveLength(2);
      expect(new Set(executions.map((result) => result.threadId)).size).toBe(2);
      const spans = executions.map((result) => {
        const diagnostic = result.raw.find((item) => item.code === "test");
        if (!diagnostic) throw new Error("Missing execution timing diagnostic");
        const [start, end] = diagnostic.message.split(":").map(Number);
        if (start === undefined || end === undefined)
          throw new Error("Missing execution span");
        return { start, end };
      });
      expect(Math.max(...spans.map((span) => span.start))).toBeLessThan(
        Math.min(...spans.map((span) => span.end)),
      );
      for (const seeded of [first, second]) {
        const finished = await job(seeded.source.id);
        expect(finished).toMatchObject({
          status: "succeeded",
          result_quality: "complete",
          attempt_count: 1,
        });
        expect(await state(seeded.projectId)).toMatchObject({
          published_job_id: seeded.source.id,
          published_spec_revision: "1",
          published_generation: "1",
          diagnostics: finished.result_diagnostics,
        });
        expect(await job(seeded.shadow.id)).toMatchObject({
          status: "queued",
          attempt_count: 0,
        });
        const attempt = attempts.find((item) => item.id === seeded.source.id);
        expect(
          renew.mock.calls
            .filter(([id]) => id === seeded.source.id)
            .every(([, token]) => token === attempt?.lease_token),
        ).toBe(true);
      }
      expect(await instance.processOnce()).toBe(false);
    } finally {
      await instance.close();
      await running;
      execution.mockRestore();
      renew.mockRestore();
      claim.mockRestore();
    }
  }, 20000);

  it("keeps the last complete publication for a degraded primary result", async () => {
    const s = await seed(
      await request("() => { throw new Error('broken rule'); }"),
      false,
      ENGINE_ID,
    );
    await pool.query(
      "UPDATE project_lint_state SET diagnostics = $2::jsonb, linted_at = clock_timestamp(), published_engine_id = 'spectral-legacy-v1' WHERE project_id = $1",
      [s.projectId, JSON.stringify(legacy)],
    );
    const before = await state(s.projectId);
    const { instance } = await consumer({}, {}, "primary");
    await instance.processOnce();
    expect(await job(s.source.id)).toMatchObject({
      status: "degraded",
      result_quality: "degraded",
    });
    expect(await state(s.projectId)).toEqual(before);
  });

  it("fences an expired primary attempt after another consumer takes over", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const primary = { ...compat, publicationMode: "primary" as const };
    const old = (await queue.claim("old-primary", ENGINE_ID, 60, primary))!;
    await new Promise((r) => setTimeout(r, 90));
    await queue.recoverExpired(100, { ...primary, engineId: ENGINE_ID });
    const next = (await queue.claim("next-primary", ENGINE_ID, 5000, primary))!;
    expect(
      await queue.finishPrimary(old, {
        quality: "complete",
        raw: [],
        studio: [],
      }),
    ).toBe(false);
    expect(
      await queue.finishPrimary(next, {
        quality: "complete",
        raw: [],
        studio: [],
      }),
    ).toBe(true);
    expect((await state(s.projectId)).published_job_id).toBe(s.source.id);
    expect(
      await queue.finishPrimary(old, {
        quality: "complete",
        raw: [],
        studio: [],
      }),
    ).toBe(false);
  });

  it("runs an immutable shadow job end to end, idempotently, without touching primary publication", async () => {
    const s = await seed(),
      before = await state(s.projectId);
    expect((await queue.requestShadow(s.source.id, ENGINE_ID))!.id).toBe(
      s.shadow.id,
    );
    expect(await queue.enqueueShadows(ENGINE_ID)).toBe(0);
    const { instance } = await consumer();
    expect(await instance.processOnce()).toBe(true);
    expect(await job(s.shadow.id)).toMatchObject({
      status: "succeeded",
      result_quality: "complete",
      attempt_count: 1,
      result_diagnostics: expect.any(Array),
    });
    expect(await state(s.projectId)).toEqual(before);
    expect(await instance.processOnce()).toBe(false);
    // Historic primary publications did not retain raw diagnostics or quality.
    const report = await queue.compareShadows(ENGINE_ID, [s.projectId]);
    expect(report.counts).toEqual({
      identical: 0,
      different: 0,
      notComparable: 1,
      unhealthy: 0,
    });
    expect(report.comparisons[0]?.reasons).toEqual([
      "missing-complete-execution",
    ]);
  });

  it("uses SKIP LOCKED so two consumers do not execute the same job", async () => {
    const s = await seed();
    const a = await consumer(),
      b = await consumer();
    const results = await Promise.all([
      a.instance.processOnce(),
      b.instance.processOnce(),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await job(s.shadow.id)).attempt_count).toBe(1);
  });

  it("retries a PostgreSQL serialization failure after claim, then succeeds", async () => {
    const s = await seed(),
      before = await state(s.projectId);
    const { instance } = await consumer();
    const spy = vi.spyOn(queue, "inputs").mockImplementationOnce(async () => {
      expect((await job(s.shadow.id)).status).toBe("running");
      await pool.query(
        "DO $$ BEGIN RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'injected serialization failure'; END $$",
      );
      return null;
    });
    try {
      await instance.processOnce();
      expect(await job(s.shadow.id)).toMatchObject({
        status: "queued",
        result_quality: "failed",
        attempt_count: 1,
        last_error_code: "transient",
      });
      await until(async () => {
        await instance.processOnce();
        return (await job(s.shadow.id)).status === "succeeded";
      });
      expect(await job(s.shadow.id)).toMatchObject({
        result_quality: "complete",
        attempt_count: 2,
      });
      expect(await state(s.projectId)).toEqual(before);
    } finally {
      spy.mockRestore();
    }
  });

  it("fails an OOM primary job once, retains complete diagnostics and processes a new request", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    await pool.query(
      "UPDATE project_lint_state SET diagnostics=$2::jsonb, linted_at=clock_timestamp() WHERE project_id=$1",
      [s.projectId, JSON.stringify(legacy)],
    );
    const before = await state(s.projectId);
    const { instance, app } = await consumer({}, {}, "primary");
    vi.spyOn(app, "run").mockRejectedValueOnce(
      new LinterExecutionError("Lint execution failed", {
        cause: Object.assign(new Error("Worker heap exceeded"), {
          code: "ERR_WORKER_OUT_OF_MEMORY",
        }),
      }),
    );
    await instance.processOnce();
    expect(await job(s.source.id)).toMatchObject({
      status: "failed",
      result_quality: "failed",
      attempt_count: 1,
      last_error_code: "worker-out-of-memory",
    });
    expect(await state(s.projectId)).toEqual(before);
    expect(await instance.processOnce()).toBe(false);
    const next = await queue.request({
      projectId: s.projectId,
      requestId: randomUUID(),
      specRevision: 1n,
      rulesetVersionId: s.versionId,
      engineId: ENGINE_ID,
      policyId: STUDIO_POLICY_ID,
    });
    await instance.processOnce();
    expect(await job(next.id)).toMatchObject({
      status: "succeeded",
      attempt_count: 1,
    });
  });

  it("recovers after lease expiry when PostgreSQL cannot record the failed attempt", async () => {
    const s = await seed(),
      before = await state(s.projectId);
    const { instance } = await consumer();
    const unavailable = async () => {
      await pool.query(
        "DO $$ BEGIN RAISE EXCEPTION USING ERRCODE = '08006', MESSAGE = 'injected connection failure'; END $$",
      );
      return null;
    };
    const inputs = vi
      .spyOn(queue, "inputs")
      .mockImplementationOnce(unavailable);
    const failure = vi
      .spyOn(queue, "failShadow")
      .mockImplementationOnce(async () => {
        await unavailable();
        return false;
      });
    try {
      await expect(instance.processOnce()).rejects.toMatchObject({
        code: "08006",
      });
      expect(await job(s.shadow.id)).toMatchObject({
        status: "running",
        attempt_count: 1,
        result_quality: null,
      });
      // Make the lease expire without waiting on wall-clock timing.
      await pool.query(
        "UPDATE lint_jobs SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE id=$1",
        [s.shadow.id],
      );
      await until(async () => {
        await instance.processOnce();
        return (await job(s.shadow.id)).status === "succeeded";
      });
      expect((await job(s.shadow.id)).attempt_count).toBe(2);
      expect(await state(s.projectId)).toEqual(before);
    } finally {
      inputs.mockRestore();
      failure.mockRestore();
    }
  });

  async function delayPublication(milliseconds: number) {
    await pool.query(
      `CREATE FUNCTION review_slow_publication() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(${milliseconds / 1000}); RETURN NEW; END $$`,
    );
    await pool.query(
      "CREATE TRIGGER review_slow_publication BEFORE UPDATE OF diagnostics ON project_lint_state FOR EACH ROW EXECUTE FUNCTION review_slow_publication()",
    );
    return async () => {
      await pool.query(
        "DROP TRIGGER review_slow_publication ON project_lint_state",
      );
      await pool.query("DROP FUNCTION review_slow_publication()");
    };
  }

  it("hands off before a slow large publication locks the job, without false heartbeat loss", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const { instance, app } = await consumer(
      { APIORA_LINTER_LEASE_MS: "3000" },
      {},
      "primary",
    );
    const diagnostics = Array.from({ length: 4000 }, (_, index) => ({
      code: "large",
      severity: "warn" as const,
      path: "#",
      message: `${index}: ${"x".repeat(1024)}`,
    }));
    vi.spyOn(app, "run").mockResolvedValueOnce({
      quality: "complete",
      raw: diagnostics,
      studio: diagnostics,
      threadId: 1,
      engineId: ENGINE_ID,
      cacheHit: false,
      cacheSize: 1,
      recycle: false,
    });
    const finish = queue.finishPrimary.bind(queue);
    let handedOff = false;
    const finishSpy = vi
      .spyOn(queue, "finishPrimary")
      .mockImplementation((job, result, handoff) =>
        finish(job, result, async () => {
          await handoff?.();
          handedOff = true;
        }),
      );
    const renew = queue.renew.bind(queue);
    let overlaps = 0;
    const renewSpy = vi.spyOn(queue, "renew").mockImplementation((...args) => {
      if (handedOff) overlaps++;
      return renew(...args);
    });
    const restore = await delayPublication(1100);
    try {
      await instance.processOnce();
      expect(handedOff).toBe(true);
      expect(overlaps).toBe(0);
      expect(await job(s.source.id)).toMatchObject({
        status: "succeeded",
        attempt_count: 1,
        lease_token: null,
        last_error_code: null,
      });
      const published = await state(s.projectId);
      expect(published.published_job_id).toBe(s.source.id);
      expect(published.diagnostics).toHaveLength(diagnostics.length);
    } finally {
      await restore();
      finishSpy.mockRestore();
      renewSpy.mockRestore();
    }
  });

  it("awaits a renewal already in flight before taking the finalization job lock", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const { instance, app } = await consumer(
      { APIORA_LINTER_LEASE_MS: "1200" },
      {},
      "primary",
    );
    const run = app.run.bind(app);
    vi.spyOn(app, "run").mockImplementationOnce(async (...args) => {
      await new Promise((done) => setTimeout(done, 550));
      return run(...args);
    });
    let release = () => {};
    const gate = new Promise<void>((done) => {
      release = done;
    });
    let started = () => {};
    const entered = new Promise<void>((done) => {
      started = done;
    });
    const renew = queue.renew.bind(queue);
    const spy = vi
      .spyOn(queue, "renew")
      .mockImplementationOnce(async (...args) => {
        started();
        await gate;
        return renew(...args);
      });
    const work = instance.processOnce();
    try {
      await entered;
      await new Promise((done) => setTimeout(done, 250));
      expect((await job(s.source.id)).status).toBe("running");
      release();
      await work;
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(await job(s.source.id)).toMatchObject({
        status: "succeeded",
        attempt_count: 1,
        lease_token: null,
      });
      expect((await state(s.projectId)).published_job_id).toBe(s.source.id);
    } finally {
      release();
      await work;
      spy.mockRestore();
    }
  });

  it("keeps renewing while finalization waits for a project state lock", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const { instance } = await consumer(
      { APIORA_LINTER_LEASE_MS: "500" },
      {},
      "primary",
    );
    const blocker = await pool.connect();
    await blocker.query("BEGIN");
    await blocker.query(
      "SELECT project_id FROM project_lint_state WHERE project_id=$1 FOR UPDATE",
      [s.projectId],
    );
    const spy = vi.spyOn(queue, "renew");
    const work = instance.processOnce();
    try {
      await new Promise((done) => setTimeout(done, 900));
      expect(spy.mock.calls.length).toBeGreaterThan(2);
      await blocker.query("ROLLBACK");
      await work;
      expect(await job(s.source.id)).toMatchObject({
        status: "succeeded",
        attempt_count: 1,
        lease_token: null,
      });
      expect((await state(s.projectId)).published_job_id).toBe(s.source.id);
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
      await work;
      spy.mockRestore();
    }
  });

  it("rolls back staged diagnostics when the lease expires during publication and fences the old token", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const before = await state(s.projectId);
    const compat = {
      publicationMode: "primary" as const,
      protocolVersion: LINT_PROTOCOL_VERSION,
      policyId: STUDIO_POLICY_ID,
    };
    const old = await queue.claim("expired-publisher", ENGINE_ID, 150, compat);
    if (!old) throw new Error("Missing test claim");
    const restore = await delayPublication(350);
    try {
      expect(
        await queue.finishPrimary(old, {
          quality: "complete",
          raw: legacy,
          studio: legacy,
        }),
      ).toBe(false);
      expect(await state(s.projectId)).toEqual(before);
      expect(await job(old.id)).toMatchObject({
        status: "running",
        attempt_count: 1,
        lease_token: old.leaseToken,
        result_quality: null,
      });
      expect(
        await queue.recoverExpired(100, { ...compat, engineId: ENGINE_ID }),
      ).toBe(1);
      const next = await queue.claim("replacement", ENGINE_ID, 5000, compat);
      if (!next) throw new Error("Missing replacement claim");
      expect(next.leaseToken).not.toBe(old.leaseToken);
      expect(
        await queue.finishPrimary(old, {
          quality: "complete",
          raw: legacy,
          studio: legacy,
        }),
      ).toBe(false);
      expect(
        await queue.finishPrimary(next, {
          quality: "complete",
          raw: legacy,
          studio: legacy,
        }),
      ).toBe(true);
      expect(await job(next.id)).toMatchObject({
        status: "succeeded",
        attempt_count: 2,
        lease_token: null,
      });
      expect((await state(s.projectId)).published_job_id).toBe(next.id);
    } finally {
      await restore();
    }
  });

  it("does not publish a job superseded during its analysis", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const before = await state(s.projectId);
    const { instance, app } = await consumer({}, {}, "primary");
    const run = app.run.bind(app);
    let nextId: string | undefined;
    vi.spyOn(app, "run").mockImplementationOnce(async (...args) => {
      const result = await run(...args);
      const next = await queue.request({
        projectId: s.projectId,
        requestId: randomUUID(),
        specRevision: 1n,
        rulesetVersionId: s.versionId,
        engineId: ENGINE_ID,
        policyId: STUDIO_POLICY_ID,
      });
      nextId = next.id;
      return result;
    });
    await instance.processOnce();
    expect((await state(s.projectId)).diagnostics).toEqual(before.diagnostics);
    expect((await job(s.source.id)).lease_token).not.toBeNull();
    await pool.query(
      "UPDATE lint_jobs SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [s.source.id],
    );
    await instance.processOnce();
    expect(await job(s.source.id)).toMatchObject({
      status: "superseded",
      attempt_count: 1,
      lease_token: null,
    });
    expect((await state(s.projectId)).published_job_id).toBe(nextId);
  });

  it("retries a transient heartbeat query timeout while retaining valid ownership", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const { instance, app } = await consumer(
      { APIORA_LINTER_LEASE_MS: "1500" },
      {},
      "primary",
    );
    const run = app.run.bind(app);
    vi.spyOn(app, "run").mockImplementationOnce(async (...args) => {
      await new Promise((done) => setTimeout(done, 750));
      return run(...args);
    });
    const spy = vi.spyOn(queue, "renew").mockImplementationOnce(async () => {
      await pool.query(
        "DO $$ BEGIN RAISE EXCEPTION USING ERRCODE='57014', MESSAGE='injected heartbeat timeout'; END $$",
      );
      return false;
    });
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      await instance.processOnce();
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(await job(s.source.id)).toMatchObject({
        status: "succeeded",
        attempt_count: 1,
        lease_token: null,
        last_error_code: null,
      });
      expect((await state(s.projectId)).published_job_id).toBe(s.source.id);
      const logs = stderr.mock.calls.map(([line]) => String(line)).join("");
      expect(logs).toContain('"event":"lint-heartbeat-deferred"');
      expect(logs).toContain('"errorCode":"57014"');
      expect(logs).not.toContain('"event":"lint-attempt-fenced"');
    } finally {
      spy.mockRestore();
      stderr.mockRestore();
    }
  });

  it("reports unexpected execution errors without blaming the YAML or replacing complete diagnostics", async () => {
    const s = await seed(undefined, false, ENGINE_ID);
    const before = await state(s.projectId);
    const { instance, app } = await consumer({}, {}, "primary");
    vi.spyOn(app, "run").mockRejectedValueOnce(
      new LinterExecutionError("Unexpected worker failure"),
    );
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      await instance.processOnce();
      expect(await job(s.source.id)).toMatchObject({
        status: "failed",
        attempt_count: 1,
        last_error_code: "execution-failed",
      });
      expect(await state(s.projectId)).toEqual(before);
      const record = stderr.mock.calls
        .map(([line]) => String(line))
        .find((line) => line.includes('"event":"lint-attempt-failed"'));
      expect(record).toBeDefined();
      expect(JSON.parse(record ?? "{}")).toMatchObject({
        code: "execution-failed",
        stage: "analysis",
        errorMessage: "Unexpected worker failure",
      });
    } finally {
      stderr.mockRestore();
    }
  });

  it("keeps an invalid immutable snapshot permanently failed", async () => {
    const input = await request();
    const s = await seed({
      ...input,
      snapshot: { ...input.snapshot, contentHash: "0".repeat(64) },
    });
    const before = await state(s.projectId);
    const { instance } = await consumer();
    await instance.processOnce();
    expect(await job(s.shadow.id)).toMatchObject({
      status: "failed",
      result_quality: "failed",
      attempt_count: 1,
      last_error_code: "invalid-input",
    });
    expect(await instance.processOnce()).toBe(false);
    expect((await job(s.shadow.id)).attempt_count).toBe(1);
    expect(await state(s.projectId)).toEqual(before);
  });

  it("renews the lease during a long Piscina analysis", async () => {
    const s = await seed(
      await request(
        '() => { const end=Date.now()+1000; while(Date.now()<end) {} return [{message:"long"}]; }',
      ),
    );
    const spy = vi.spyOn(queue, "renew");
    try {
      const { instance } = await consumer({ APIORA_LINTER_LEASE_MS: "200" });
      await instance.processOnce();
      expect(spy.mock.calls.length).toBeGreaterThan(2);
      expect(await job(s.shadow.id)).toMatchObject({
        status: "succeeded",
        attempt_count: 1,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("fences an old attempt after expiry and recovery, including attempts to publish via the primary API", async () => {
    const s = await seed(),
      before = await state(s.projectId);
    const old = (await queue.claim("old", ENGINE_ID, 60, compat))!;
    await new Promise((r) => setTimeout(r, 90));
    expect(
      await queue.recoverExpired(100, { ...compat, engineId: ENGINE_ID }),
    ).toBe(1);
    const replacement = (await queue.claim(
      "replacement",
      ENGINE_ID,
      5000,
      compat,
    ))!;
    expect(await queue.renew(old.id, old.leaseToken, 500)).toBe(false);
    expect(
      await queue.finishShadow(old, {
        quality: "complete",
        raw: [],
        studio: [],
      }),
    ).toBe(false);
    expect(
      await queue.publish(replacement.id, replacement.leaseToken, []),
    ).toBe(false);
    expect(
      await queue.finishShadow(replacement, {
        quality: "complete",
        raw: [],
        studio: [],
      }),
    ).toBe(true);
    expect(await state(s.projectId)).toEqual(before);
  });

  it("does not reserve work while Piscina is saturated", async () => {
    const s = await seed(
      await request(
        "() => { const end=Date.now()+300; while(Date.now()<end) {} return []; }",
      ),
    );
    const { app, instance } = await consumer();
    const active = app.run(s.input);
    expect(await instance.processOnce()).toBe(false);
    expect((await job(s.shadow.id)).attempt_count).toBe(0);
    await active;
    await instance.processOnce();
    expect((await job(s.shadow.id)).status).toBe("succeeded");
  });

  it("keeps complete legacy diagnostics when Spectral returns a degraded shadow", async () => {
    const s = await seed(
        await request("() => { throw new Error('broken rule'); }"),
      ),
      before = await state(s.projectId);
    await (await consumer()).instance.processOnce();
    expect(await job(s.shadow.id)).toMatchObject({
      status: "degraded",
      result_quality: "degraded",
      attempt_count: 1,
    });
    expect(await state(s.projectId)).toEqual(before);
  });

  it("retries S3 503 responses with backoff, recovers, and bounds the attempt budget", async () => {
    const server = createServer((_req, res) => {
      res.writeHead(503, { "content-type": "application/xml" });
      res.end(
        "<Error><Code>ServiceUnavailable</Code><Message>temporary</Message></Error>",
      );
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("No proxy port");
    const s = await seed();
    const failed = await consumer(
      {},
      { APIORA_S3_ENDPOINT: `http://127.0.0.1:${address.port}` },
    );
    try {
      await failed.instance.processOnce();
      expect(await job(s.shadow.id)).toMatchObject({
        status: "queued",
        attempt_count: 1,
        result_quality: "failed",
        last_error_code: "transient",
      });
      expect((await job(s.shadow.id)).available_at).toBeInstanceOf(Date);
      await new Promise((r) => setTimeout(r, 100));
      await (await consumer()).instance.processOnce();
      expect(await job(s.shadow.id)).toMatchObject({
        status: "succeeded",
        attempt_count: 2,
      });
      const budget = await seed();
      await pool.query("UPDATE lint_jobs SET max_attempts=2 WHERE id=$1", [
        budget.shadow.id,
      ]);
      await failed.instance.processOnce();
      await new Promise((r) => setTimeout(r, 100));
      await failed.instance.processOnce();
      expect(await job(budget.shadow.id)).toMatchObject({
        status: "failed",
        attempt_count: 2,
        result_quality: "failed",
      });
    } finally {
      await failed.instance.close();
      server.closeAllConnections();
      await new Promise<void>((done, reject) =>
        server.close((err) => (err ? reject(err) : done())),
      );
    }
  }, 15000);

  it("rejects incompatible engines, protocols, policies and primary jobs", async () => {
    const s = await seed(undefined, false);
    await pool.query("DELETE FROM lint_jobs WHERE id=$1", [s.shadow.id]);
    const other = await queue.requestShadow(
      s.source.id,
      "spectral-piscina-v1:" + "0".repeat(64),
    );
    const protocol = await queue.requestShadow(
      s.source.id,
      ENGINE_ID,
      STUDIO_POLICY_ID,
      2,
    );
    const policy = await queue.requestShadow(
      s.source.id,
      ENGINE_ID,
      "studio-next",
    );
    const { instance } = await consumer();
    expect(await instance.processOnce()).toBe(false);
    for (const id of [s.source.id, other!.id, protocol!.id, policy!.id])
      expect(await job(id)).toMatchObject({
        status: "queued",
        attempt_count: 0,
      });
    const app = await create();
    expect(
      () =>
        new ShadowConsumer(
          queue,
          app,
          { ...config(), engineId: "spectral-piscina-v1:" + "0".repeat(64) },
          1,
        ),
    ).toThrow("does not match");
  });

  it("refuses an obsolete shadow after a newer revision is requested", async () => {
    const s = await seed();
    const claimed = (await queue.claim("stale", ENGINE_ID, 5000, compat))!;
    await pool.query(
      "INSERT INTO project_spec_revisions(project_id,revision,content_hash) VALUES ($1,2,$2)",
      [s.projectId, "f".repeat(64)],
    );
    await pool.query("UPDATE projects SET spec_revision=2 WHERE id=$1", [
      s.projectId,
    ]);
    await queue.request({
      projectId: s.projectId,
      requestId: randomUUID(),
      specRevision: 2n,
      rulesetVersionId: s.versionId,
      engineId: "spectral-legacy-v1",
      policyId: STUDIO_POLICY_ID,
    });
    const before = await state(s.projectId);
    expect(
      await queue.finishShadow(claimed, {
        quality: "complete",
        raw: [],
        studio: [],
      }),
    ).toBe(false);
    expect((await job(s.shadow.id)).status).toBe("superseded");
    expect(await state(s.projectId)).toEqual(before);
  });
  for (const signal of ["SIGKILL", "SIGTERM"] as const)
    it(`recovers a job after ${signal} and stops further claims`, async () => {
      const s = await seed(
        await request(
          "() => { const end=Date.now()+1000; while(Date.now()<end) {} return []; }",
        ),
      );
      const next = await seed();
      const before = await state(s.projectId);
      const child = spawn(
        process.execPath,
        [
          resolve(
            process.env.APIORA_LINTER_TEST_DEPLOY_DIR ?? ".",
            "dist/main.js",
          ),
          "--consume-shadow",
        ],
        {
          env: {
            ...process.env,
            ...env,
            DATABASE_URL: postgres.getConnectionUri(),
            APIORA_LINTER_SHADOW_ENGINE_ID: ENGINE_ID,
            APIORA_LINTER_LEASE_MS: "300",
            APIORA_LINTER_SHUTDOWN_MS: "100",
            APIORA_LINTER_POLL_MS: "10",
            APIORA_LINTER_BACKOFF_MS: "20",
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      const exit = new Promise<{
        code: number | null;
        signal: NodeJS.Signals | null;
      }>((done, reject) => {
        child.once("exit", (code, signal) => done({ code, signal }));
        child.once("error", reject);
      });
      try {
        await until(async () => (await job(s.shadow.id)).status === "running");
        child.kill(signal);
        const outcome = await exit;
        if (signal === "SIGTERM") expect(outcome.code).toBe(0);
        else expect(outcome.signal).toBe("SIGKILL");
        expect((await job(next.shadow.id)).attempt_count).toBe(0);
        const { instance } = await consumer();
        await until(async () => {
          await instance.processOnce();
          return (await job(s.shadow.id)).status === "succeeded";
        });
        expect((await job(s.shadow.id)).attempt_count).toBe(2);
        expect(await state(s.projectId)).toEqual(before);
      } finally {
        if (child.exitCode === null && child.signalCode === null)
          child.kill("SIGKILL");
      }
    }, 15000);

  it("preserves all six Business BPCE references in shadow storage", async () => {
    const bundle = await prepareRulesetBundle(
      resolve("../../packages/oas-spectral"),
      "fixtures/business-bpce/ruleset.yaml",
    );
    const reference = await putImmutableObject(
      client,
      env.APIORA_S3_BUCKET!,
      `business/${bundle.hash}.json`,
      bundle.bytes,
      "application/json",
    );
    const path = join(root, "reference-business.json");
    await writeFile(path, bundle.bytes);
    const { instance } = await consumer();
    for (const content of Object.values(businessReferenceCases)) {
      const bytes = Buffer.from(content);
      const input = {
        snapshot: await putImmutableObject(
          client,
          env.APIORA_S3_BUCKET!,
          `business/${objectHash(bytes)}.yaml`,
          bytes,
          "application/yaml",
        ),
        bundle: reference,
        bundleHash: bundle.hash,
      };
      const s = await seed(input),
        before = await state(s.projectId);
      await instance.processOnce();
      const stored = await job(s.shadow.id);
      const expected = await lintOpenApiContent(content, {
        attachPositions: false,
        rulesetRef: { kind: "bundle", path, hash: bundle.hash },
      });
      expect(stored.result_quality).toBe("complete");
      expect(stored.result_raw_diagnostics).toEqual(expected);
      expect(stored.result_diagnostics).toEqual(
        filterStudioLintDiagnostics(expected),
      );
      expect(await state(s.projectId)).toEqual(before);
    }
  }, 30000);

  it("renews its lease while immutable S3 downloads are deliberately slow", async () => {
    const s = await seed();
    const server = createServer((req, res) => {
      setTimeout(() => {
        const upstream = httpRequest(
          new URL(req.url!, env.APIORA_S3_ENDPOINT),
          { method: req.method, headers: req.headers },
          (response) => {
            res.writeHead(response.statusCode!, response.headers);
            response.pipe(res);
          },
        );
        upstream.on("error", () => {
          res.writeHead(502);
          res.end();
        });
        req.pipe(upstream);
      }, 500);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("No proxy port");
    const spy = vi.spyOn(queue, "renew");
    const slow = await consumer(
      { APIORA_LINTER_LEASE_MS: "180" },
      { APIORA_S3_ENDPOINT: `http://127.0.0.1:${address.port}` },
    );
    try {
      await slow.instance.processOnce();
      expect(spy.mock.calls.length).toBeGreaterThan(2);
      expect(await job(s.shadow.id)).toMatchObject({
        status: "succeeded",
        attempt_count: 1,
      });
    } finally {
      spy.mockRestore();
      await slow.instance.close();
      server.closeAllConnections();
      await new Promise<void>((done, reject) =>
        server.close((error) => (error ? reject(error) : done())),
      );
    }
  });
});
