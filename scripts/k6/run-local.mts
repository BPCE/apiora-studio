// Local-only k6 harness: isolated Compose volumes, real application processes and SELECTs.
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp, readFile, statfs, writeFile } from "node:fs/promises";
import { openSync, closeSync } from "node:fs";
import { cpus, loadavg, tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { createServer } from "node:http";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

const root = resolve(import.meta.dirname, "../..");
const backend = join(root, "apps/backend");
const require = createRequire(join(backend, "package.json"));
const exec = promisify(execFile);
const { Pool } = require("pg");
const { drizzle } = require("drizzle-orm/node-postgres");
const { migrate } = require("drizzle-orm/node-postgres/migrator");
const { S3Client } = require("@aws-sdk/client-s3");
const { prepareRulesetBundle } = require("@apiora/oas-spectral");
const { RulesetVersionAdapter } = require(
  join(backend, "dist/src/infrastructure/database/ruleset-version.adapter.js"),
);
const { S3RulesetBundleAdapter } = require(
  join(backend, "dist/src/infrastructure/storage/s3-ruleset-bundle.adapter.js"),
);
const schema = require(
  join(backend, "dist/src/infrastructure/database/schema.js"),
);
const bcrypt = require("bcrypt");
const docker = process.env.BENCHMARK_DOCKER === "true";
const burst = process.env.BURST === "true";
const saveTrace = process.env.BENCHMARK_SAVE_TRACE;
if (saveTrace && (!docker || !burst))
  throw new Error("Save tracing is restricted to an isolated Docker burst");
if (
  burst &&
  (!docker ||
    process.env.VUS !== "20" ||
    process.env.ITERATIONS !== "1" ||
    process.env.DURATION)
)
  throw new Error(
    "Burst requires isolated Docker, 20 VUs, one iteration and no duration",
  );
const runId = randomUUID();
const databasePassword = randomUUID();
const project = `apiora-k6-${runId}`;
const composeArgs = [
  "compose",
  "-p",
  project,
  "-f",
  join(root, "compose.loadtest.yaml"),
  ...(docker ? ["--profile", "applications"] : []),
];
const artifacts = await mkdtemp(join(tmpdir(), "apiora-k6-"));
const children: ReturnType<typeof spawn>[] = [];
const samples: {
  time: string;
  pid: number;
  cpuLifetimePercent: number;
  rssKiB: number;
}[] = [];
const queueSamples: Record<string, unknown>[] = [];
const measurementErrors: string[] = [];
const storageSamples: Record<string, unknown>[] = [];
const storageSizeSql = `SELECT
            clock_timestamp() AS sampled_at,
            pg_database_size(current_database())::text AS database_bytes,
            pg_total_relation_size('lint_jobs')::text AS jobs_relation_bytes,
            pg_total_relation_size('project_lint_state')::text AS state_relation_bytes,
            count(*)::int AS job_count,
            coalesce(sum(pg_column_size(result_diagnostics)),0)::text AS studio_stored_bytes,
            coalesce(sum(pg_column_size(result_raw_diagnostics)),0)::text AS raw_stored_bytes
            FROM lint_jobs`;
const endurance = process.env.BENCHMARK_ENDURANCE === "true";
const trace = process.env.BENCHMARK_TRACE === "true";
const hostSamples: Record<string, unknown>[] = [];
const completedForTrace = new Set<string>();
let fastJobs = 0;
let slowJobs = 0;
let diagnosticStop: string | undefined;
let traceStopRequested = false;
const stoppedProjects = new Set<string>();
let dockerSampling: Promise<void> | undefined;
const dockerSamples: Record<string, unknown>[] = [];
const containerServices = ["backend", "linter-a", "linter-b"];
const containerPrefix = `${project}-`;
let loadGenerator: ReturnType<typeof spawn> | undefined;
let safetyStop: string | undefined;
let measurementStartedAt: number | undefined;

function stopLoad(reason: string, safety = true) {
  if (safetyStop || diagnosticStop) return;

  if (safety) safetyStop = reason;
  else diagnosticStop = reason;
  console.error(`Benchmark stop: ${reason}`);
  loadGenerator?.kill("SIGINT"); // Diagnostic stops wait for verified, parked VUs; services drain their own work.
}
const secret = randomUUID();
let pool: InstanceType<typeof Pool> | undefined;
let s3;
let sampler: ReturnType<typeof setInterval> | undefined;
let sampling: Promise<void> | undefined;
const sqlServer = createServer();

async function compose(...args: string[]) {
  return (
    await exec("docker", [...composeArgs, ...args], {
      maxBuffer: 4 * 1024 * 1024,
      env: {
        ...process.env,
        APIORA_BENCHMARK_IMAGE: `apiora-k6-app:${runId}`,
        APIORA_BENCHMARK_DB_PASSWORD: databasePassword,
      },
    })
  ).stdout.trim();
}

async function freePort() {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((done, reject) =>
    server.close((error) => (error ? reject(error) : done())),
  );
  return port;
}

function start(name: string, script: string, env: NodeJS.ProcessEnv) {
  const fd = openSync(join(artifacts, `${name}.log`), "w", 0o600);
  const child = spawn(process.execPath, [script], {
    cwd: backend,
    env,
    stdio: ["ignore", fd, fd],
  });
  closeSync(fd);
  children.push(child);
  return child;
}

async function api(base: string, path: string, body: unknown, token?: string) {
  const res = await fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok)
    throw new Error(`Benchmark preparation ${path}: HTTP ${res.status}`);

  return res.json() as Promise<Record<string, string>>;
}

try {
  if (
    process.env.VUS === "20" &&
    (!docker || process.env.ALLOW_20_VUS !== "true")
  )
    throw new Error(
      "20 VUs require isolated Docker mode and explicit approval",
    );
  if (
    process.env.VUS === "50" &&
    (!docker || process.env.ALLOW_50_VUS !== "true")
  )
    throw new Error(
      "50 VUs require isolated Docker mode and explicit approval",
    );
  if (Number(process.versions.node.split(".")[0]) !== 24)
    throw new Error("Node.js 24 required");

  // Never accept an external target, user project, database or credentials.
  if (
    process.env.PROJECT_ID ||
    process.env.BASE_URL ||
    process.env.DATABASE_URL
  )
    throw new Error(
      "Unset PROJECT_ID, BASE_URL and DATABASE_URL; this runner creates its own isolated target",
    );

  if (docker) {
    const disk = await statfs(root);
    if (disk.bavail * disk.bsize < 15 * 1024 ** 3)
      throw new Error("At least 15 GiB host disk space required");
    console.log(`Building isolated benchmark image; artifacts: ${artifacts}`);
    await compose("build", "backend");
  }
  await compose(
    "up",
    "-d",
    "--wait",
    "--wait-timeout",
    "120",
    "postgres",
    "seaweedfs",
  );
  const pgPort = (await compose("port", "postgres", "5432")).split(":").at(-1);
  const s3Port = (await compose("port", "seaweedfs", "8333")).split(":").at(-1);
  const databaseUrl = new URL("postgresql://127.0.0.1/apiora_k6");
  databaseUrl.username = "benchmark";
  databaseUrl.password = databasePassword;
  if (!pgPort || !s3Port) throw new Error("Missing isolated service port");
  databaseUrl.port = pgPort;
  pool = new Pool({ connectionString: databaseUrl.href, max: 3 });
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder: join(backend, "drizzle") });
  const { stdout } = docker
    ? {
        stdout: await compose(
          "run",
          "--rm",
          "--no-deps",
          "linter-a",
          "node",
          "apps/linter/dist/main.js",
          "--engine-id",
        ),
      }
    : await exec(process.execPath, [
        join(root, "apps/linter/dist/main.js"),
        "--engine-id",
      ]);
  const engineId = stdout.trim();

  if (
    process.env.EXPECTED_ENGINE_ID &&
    process.env.EXPECTED_ENGINE_ID !== engineId
  )
    throw new Error("Engine differs from the approved reference");

  const s3Endpoint = `http://127.0.0.1:${s3Port}`;
  s3 = new S3Client({
    endpoint: s3Endpoint,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: "benchmark",
      secretAccessKey: "benchmark-local-only",
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  const prepared = await prepareRulesetBundle(
    join(root, "packages/oas-spectral"),
    "fixtures/business-bpce/ruleset.yaml",
  );

  if (
    process.env.EXPECTED_BUNDLE_HASH &&
    process.env.EXPECTED_BUNDLE_HASH !== prepared.hash
  )
    throw new Error("Bundle differs from the approved reference");

  const bundles = new S3RulesetBundleAdapter(s3, "apiora-k6");
  const reference = await bundles.put(prepared.bytes, prepared.hash);
  const rulesetId = randomUUID();
  // Metadata is benchmark-only. Immutable registration and promotion reuse production operations.
  await pool.query(
    `INSERT INTO rulesets(id,name,slug,source,is_platform_default,storage_key)
    VALUES ($1,'Business API','bpce-business-api','builtin',true,'unused-benchmark-source')`,
    [rulesetId],
  );
  const versions = new RulesetVersionAdapter(db, engineId);
  const version = await versions.register({
    rulesetId,
    bundleHash: prepared.hash,
    reference,
    commitSha: null,
  });
  await bundles.read(version);
  await versions.promote(rulesetId, version.id);
  const port = await freePort();
  let base = `http://127.0.0.1:${port}`;
  const password = randomUUID();
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: "test",
    PORT: String(port),
    DATABASE_URL: databaseUrl.href,
    JWT_SECRET: randomUUID(),
    ADMIN_EMAIL: "admin@benchmark.invalid",
    ADMIN_PASSWORD_HASH: await bcrypt.hash(password, 10),
    CORS_ORIGINS: base,
    APIORA_STORAGE_ROOT: join(artifacts, "storage"),
    APIORA_RULESET_PATH: join(
      root,
      "packages/oas-spectral/fixtures/business-bpce/ruleset.yaml",
    ),
    APIORA_LINTER_ENGINE_ID: engineId,
    APIORA_LINTER_THREADS: "1",
    APIORA_LINTER_WORKER_HEAP_MB:
      process.env.APIORA_LINTER_WORKER_HEAP_MB || "256",
    APIORA_LINTER_POLL_MS: process.env.APIORA_LINTER_POLL_MS || "1000",
    APIORA_LINTER_MAX_QUEUE: "0",
    APIORA_S3_BUCKET: "apiora-k6",
    APIORA_S3_ENDPOINT: s3Endpoint,
    APIORA_S3_REGION: "us-east-1",
    APIORA_S3_FORCE_PATH_STYLE: "true",
    APIORA_S3_ACCESS_KEY_ID: "benchmark",
    APIORA_S3_SECRET_ACCESS_KEY: "benchmark-local-only",
    ...(trace
      ? { BENCHMARK_TRACE_FILE: join(artifacts, "pipeline.jsonl") }
      : {}),
  };
  const back = docker
    ? undefined
    : start("backend", join(backend, "dist/src/main.js"), env);
  const lintFd = openSync(join(artifacts, "linter.log"), "w", 0o600);
  const linter = docker
    ? undefined
    : spawn(
        process.execPath,
        [
          ...(trace
            ? ["--import", join(root, "scripts/k6/trace-pipeline.mjs")]
            : []),
          ...(endurance
            ? ["--import", join(root, "scripts/k6/observe-linter.mjs")]
            : []),
          join(root, "apps/linter/dist/main.js"),
          "--consume",
        ],
        { cwd: root, env, stdio: ["ignore", lintFd, lintFd] },
      );
  closeSync(lintFd);
  if (linter) children.push(linter);
  if (docker) {
    const dockerDatabaseUrl = new URL(databaseUrl);
    dockerDatabaseUrl.hostname = "postgres";
    dockerDatabaseUrl.port = "5432";
    const dockerEnv = {
      ...env,
      PATH: undefined,
      HOME: undefined,
      PORT: "3000",
      DATABASE_URL: dockerDatabaseUrl.href,
      BENCHMARK_OBSERVE_QUEUE: "true",
      APIORA_S3_ENDPOINT: "http://seaweedfs:8333",
      APIORA_STORAGE_ROOT: "/tmp/apiora",
      APIORA_RULESET_PATH:
        "/workspace/packages/oas-spectral/fixtures/business-bpce/ruleset.yaml",
      APIORA_LINTER_WORKER_HEAP_MB: "768",
      APIORA_LINTER_POLL_MS: "1000",
      BENCHMARK_TRACE_FILE: undefined,
    };
    if (saveTrace)
      await writeFile(
        join(artifacts, "save-trace.cjs"),
        await readFile(saveTrace),
        { mode: 0o600 },
      );
    const override = join(artifacts, "compose-applications.json");
    await writeFile(
      override,
      JSON.stringify({
        services: Object.fromEntries(
          containerServices.map((name) => [
            name,
            {
              environment: Object.fromEntries(
                Object.entries(dockerEnv).map(([key, value]) => [
                  key,
                  value?.replaceAll("$", () => "$$"),
                ]),
              ),
              ...(name === "backend"
                ? saveTrace
                  ? {
                      volumes: [
                        `${resolve(saveTrace)}:/benchmark-save-trace.cjs:ro`,
                      ],
                      command: [
                        "node",
                        "--require",
                        "/benchmark-save-trace.cjs",
                        "apps/backend/dist/src/main.js",
                      ],
                    }
                  : {}
                : {
                    command: [
                      "node",
                      "--import",
                      "/workspace/scripts/k6/observe-linter.mjs",
                      "apps/linter/dist/main.js",
                      "--consume",
                    ],
                  }),
            },
          ]),
        ),
      }),
      { mode: 0o600 },
    );
    composeArgs.push("-f", override);
    await compose("up", "-d", "backend", "linter-a", "linter-b");
    base = `http://127.0.0.1:${(await compose("port", "backend", "3000")).split(":").at(-1)}`;
    await writeFile(
      join(artifacts, "containers.json"),
      await compose("ps", "--format", "json"),
    );
  }
  let ready = false;

  for (let attempt = 0; attempt < 120; attempt++) {
    if (docker && attempt % 10 === 0) {
      const states = await compose("ps", "--all", "--format", "json");
      if (
        states
          .split("\n")
          .filter(Boolean)
          .some((line) => JSON.parse(line).State === "exited")
      )
        throw new Error(
          "Benchmark application exited; inspect retained container logs",
        );
    }
    if (!docker && (back!.exitCode !== null || linter!.exitCode !== null))
      throw new Error("Application exited; inspect local logs");

    try {
      ready = (
        await fetch(`${base}/v1/health/ready`, {
          signal: AbortSignal.timeout(1000),
        })
      ).ok;
    } catch {
      /* booting */
    }

    if (ready) break;

    await sleep(500);
  }

  if (!ready) throw new Error("Benchmark backend did not become ready");

  const admin = await api(base, "/v1/admin/auth/login", {
    email: env.ADMIN_EMAIL,
    password,
  });
  const workspace = await api(
    base,
    "/v1/workspaces",
    { name: project, email: "workspace@benchmark.invalid", password },
    admin.token,
  );
  const auth = await api(base, "/v1/auth/login", {
    email: "workspace@benchmark.invalid",
    password,
  });
  await pool.end();
  pool = new Pool({
    connectionString: databaseUrl.href,
    max: 2,
    options: "-c default_transaction_read_only=on",
  });
  sqlServer.on("request", async (req, res) => {
    try {
      const url = new URL(req.url!, "http://localhost");

      if (
        req.method !== "GET" ||
        !["/result", "/ready"].includes(url.pathname) ||
        req.headers.authorization !== `Bearer ${secret}`
      ) {
        res.writeHead(403).end();
        return;
      }

      if (url.pathname === "/ready") {
        const { rows } = await pool.query(
          `SELECT
          NOT EXISTS (SELECT 1 FROM ruleset_promotions WHERE completed_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM lint_jobs j JOIN projects p ON p.id=j.project_id
            WHERE p.workspace_id=$1 AND j.status IN ('queued','running')) AS ready`,
          [workspace.id],
        );
        if (
          rows[0]?.ready &&
          measurementStartedAt === undefined &&
          (!burst || url.searchParams.get("measure") === "true")
        )
          measurementStartedAt = Date.now() + (burst ? 5000 : 0);
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify({ ...rows[0], startAt: measurementStartedAt }));
        return;
      }

      const projectId = url.searchParams.get("projectId"),
        requestId = url.searchParams.get("requestId");

      if (
        ![projectId, requestId].every((id) => /^[a-f0-9-]{36}$/.test(id ?? ""))
      ) {
        res.writeHead(400).end();
        return;
      }

      // Parameterized SELECT only; restricted to this newly created benchmark workspace.
      const { rows } = await pool.query(
        `SELECT j.id,j.spec_revision,j.generation,j.ruleset_version_id,
        j.engine_id,j.policy_id,j.protocol_version,j.publication_mode,j.status,j.result_quality,j.attempt_count,
        j.created_at,j.available_at,j.started_at,j.finished_at,
        r.content_hash,v.bundle_hash,s.published_job_id,s.published_generation,s.published_spec_revision,
        s.published_ruleset_version_id,s.published_engine_id,s.published_policy_id,s.requested_job_id,
        CASE WHEN j.status='succeeded' THEN (
          SELECT jsonb_build_object(
            'error',count(*) FILTER (WHERE d->>'severity'='error'),
            'warn',count(*) FILTER (WHERE d->>'severity'='warn'),
            'info',count(*) FILTER (WHERE d->>'severity'='info'),
            'hint',count(*) FILTER (WHERE d->>'severity'='hint'))
          FROM jsonb_array_elements(j.result_diagnostics) d
        ) END AS expected_summary,
        CASE WHEN j.status='succeeded' THEN (
          SELECT jsonb_agg(value || jsonb_build_object('ordinal',ordinal) ORDER BY rank,ordinal)
          FROM (
            SELECT value,ordinal,CASE value->>'severity'
              WHEN 'info' THEN 0 WHEN 'hint' THEN 0 WHEN 'error' THEN 1 ELSE 2 END AS rank
            FROM jsonb_array_elements(j.result_diagnostics) WITH ORDINALITY d(value,ordinal)
            ORDER BY rank,ordinal LIMIT 40
          ) selected
        ) END AS expected_items,
        extract(epoch from (j.finished_at-j.started_at))*1000 AS processing_ms,
        extract(epoch from (j.started_at-j.created_at))*1000 AS queue_ms
        FROM lint_jobs j JOIN projects p ON p.id=j.project_id
        JOIN project_spec_revisions r ON r.project_id=j.project_id AND r.revision=j.spec_revision
        JOIN ruleset_versions v ON v.id=j.ruleset_version_id
        JOIN project_lint_state s ON s.project_id=p.id
        WHERE p.workspace_id=$1 AND p.id=$2 AND j.request_id=$3 AND r.save_request_id=$3`,
        [workspace.id, projectId, requestId],
      );

      if (rows.length > 1) throw new Error("Ambiguous benchmark request");
      const job = rows[0];
      if (
        trace &&
        job?.status === "succeeded" &&
        job.result_quality === "complete" &&
        job.published_job_id === job.id &&
        !completedForTrace.has(job.id)
      ) {
        completedForTrace.add(job.id);
        if (Number(job.processing_ms) < 3000) fastJobs++;
        if (Number(job.processing_ms) > 5000) slowJobs++;
        if (fastJobs >= 10 && slowJobs >= 10 && !diagnosticStop)
          traceStopRequested = true;
      }

      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(
          JSON.stringify(
            rows[0] ? { ...rows[0], stop_requested: traceStopRequested } : {},
          ),
        );
    } catch {
      res.writeHead(503).end();
    }
  });
  await new Promise<void>((done) => sqlServer.listen(0, "127.0.0.1", done));
  const sqlPort = (sqlServer.address() as { port: number }).port;
  sampler = setInterval(() => {
    if (sampling) return;

    sampling = (
      docker
        ? Promise.resolve({ stdout: "" })
        : exec("ps", [
            "-p",
            `${back?.pid},${linter?.pid}`,
            "-o",
            "pid=,%cpu=,rss=",
          ])
    )
      .then(async ({ stdout }) => {
        for (const line of stdout.trim().split("\n")) {
          const [pid, cpu, rss] = line.trim().split(/\s+/).map(Number);

          if ([pid, cpu, rss].every(Number.isFinite))
            samples.push({
              time: new Date().toISOString(),
              pid,
              cpuLifetimePercent: cpu,
              rssKiB: rss,
            });
        }
      })
      .then(() => {
        if (!endurance) return;

        for (const point of samples.slice(-2)) {
          const limitMiB = point.pid === linter?.pid ? 3072 : 2048;
          if (point.rssKiB > limitMiB * 1024)
            stopLoad(`Process ${point.pid} RSS exceeded ${limitMiB} MiB`);
        }
      })
      .catch(() => {
        /* resource sampling unavailable on this host */
      })
      .then(async () => {
        const { rows } = await pool.query(
          `SELECT clock_timestamp() AS sampled_at,
          count(*) FILTER (WHERE j.status='queued')::int AS queued,
          count(*) FILTER (WHERE j.status='queued' AND j.available_at<=clock_timestamp())::int AS eligible,
          count(*) FILTER (WHERE j.status='running')::int AS running,
          count(*) FILTER (WHERE j.status='running' AND j.lease_expires_at<=clock_timestamp())::int AS expired_running,
          coalesce(max(extract(epoch FROM (clock_timestamp()-j.available_at))*1000)
            FILTER (WHERE j.status='queued' AND j.available_at<=clock_timestamp()),0) AS oldest_eligible_ms
          FROM lint_jobs j JOIN projects p ON p.id=j.project_id
          WHERE p.workspace_id=$1 AND j.engine_id=$2 AND j.publication_mode='primary'`,
          [workspace.id, engineId],
        );
        queueSamples.push(rows[0]);
        if (
          trace &&
          !docker &&
          (back!.exitCode !== null || linter!.exitCode !== null)
        )
          stopLoad("Observed application PID exited");
        if (
          (trace || docker) &&
          queueSamples.length % (docker ? 5 : 15) === 0 &&
          !dockerSampling
        ) {
          dockerSampling = exec("docker", [
            "stats",
            "--no-stream",
            "--format",
            "{{json .}}",
            `${project}-postgres-1`,
            `${project}-seaweedfs-1`,
            ...(docker
              ? containerServices.map((name) => `${containerPrefix}${name}-1`)
              : []),
          ])
            .then(async ({ stdout }) => {
              const cgroups = docker
                ? await Promise.all(
                    containerServices.map(async (service) => ({
                      service,
                      data: await compose(
                        "exec",
                        "-T",
                        service,
                        "sh",
                        "-c",
                        "cat /sys/fs/cgroup/cpu.stat /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.peak /sys/fs/cgroup/memory.events; grep VmRSS /proc/1/status",
                      ),
                    })),
                  )
                : [];
              dockerSamples.push({
                cgroups,
                time: new Date().toISOString(),
                containers: stdout
                  .trim()
                  .split("\n")
                  .map((line) => JSON.parse(line)),
              });
              await writeFile(
                join(artifacts, "docker-samples.json"),
                JSON.stringify(dockerSamples, null, 2),
              );
            })
            .catch((error: unknown) => {
              measurementErrors.push(`Docker observation: ${String(error)}`);
              console.error("Docker observation unavailable", String(error));
            })
            .finally(() => {
              dockerSampling = undefined;
            });
        }
        if ((trace || docker) && queueSamples.length % 5 === 0) {
          const before = new Date().toISOString();
          const [vm, swap, pressure, postgres] = await Promise.all([
            exec("vm_stat", []),
            exec("sysctl", ["vm.swapusage"]),
            exec("memory_pressure", ["-Q"]),
            pool.query(`SELECT
              (SELECT row_to_json(d) FROM pg_stat_database d WHERE datname=current_database()) AS database,
              (SELECT row_to_json(b) FROM pg_stat_bgwriter b) AS bgwriter,
              current_setting('track_io_timing') AS track_io_timing,
              (SELECT json_agg(a) FROM (SELECT backend_type,state,wait_event_type,wait_event,count(*)
                FROM pg_stat_activity WHERE datname=current_database()
                GROUP BY backend_type,state,wait_event_type,wait_event) a) AS activity`),
          ]);
          const cpuTimes = cpus().reduce(
            (sum, item) => {
              for (const [key, value] of Object.entries(item.times))
                sum[key] = (sum[key] ?? 0) + value;
              return sum;
            },
            {} as Record<string, number>,
          );
          hostSamples.push({
            before,
            after: new Date().toISOString(),
            cpuTimes,
            load: loadavg(),
            vm: vm.stdout,
            swap: swap.stdout,
            pressure: pressure.stdout,
            postgres: postgres.rows[0],
          });
          await writeFile(
            join(artifacts, "host-samples.json"),
            JSON.stringify(hostSamples, null, 2),
          );
        }
        if (
          (endurance || docker) &&
          (queueSamples.length === 1 || queueSamples.length % 60 === 0)
        ) {
          const { rows: sizes } = await pool.query(storageSizeSql);
          const disk = await statfs(root);
          const hostFreeBytes = disk.bavail * disk.bsize;
          const pressure = await exec("memory_pressure", ["-Q"]);
          const freePercent = Number(
            pressure.stdout.match(/free percentage: (\d+)%/)?.[1],
          );
          storageSamples.push({
            ...sizes[0],
            hostFreeBytes,
            memoryFreePercent: Number.isFinite(freePercent)
              ? freePercent
              : null,
          });
          await Promise.all([
            writeFile(
              join(artifacts, "storage-samples.json"),
              JSON.stringify(storageSamples, null, 2),
            ),
            writeFile(
              join(artifacts, "resources.json"),
              JSON.stringify(samples, null, 2),
            ),
            writeFile(
              join(artifacts, "queue-samples.json"),
              JSON.stringify(queueSamples, null, 2),
            ),
          ]);
          if (hostFreeBytes < (docker ? 15 : 5) * 1024 ** 3)
            stopLoad(`Host free disk fell below ${docker ? 15 : 5} GiB`);
          if (Number.isFinite(freePercent) && freePercent < 10)
            stopLoad("System memory free percentage fell below 10%");
        }
      })
      .catch((error: unknown) => {
        measurementErrors.push(String(error));
        console.error("Resource observation failed", String(error));
      })
      .finally(() => {
        sampling = undefined;
      });
  }, 1000);
  let specFile = "";

  let smallSpecFile = "";
  if (process.env.DATASET === "mixed") {
    smallSpecFile = join(artifacts, "openapi-1k.yaml");
    specFile = join(artifacts, "openapi-10k.yaml");
    for (const [groups, output] of [
      ["0", smallSpecFile],
      ["37", specFile],
    ] as const)
      await exec("python3", [
        join(root, "scripts/generate-petstore-large.py"),
        "--groups",
        groups,
        "--variants",
        "0",
        "--output",
        output,
      ]);
  } else if (process.env.DATASET === "large") {
    if (process.env.SPEC_FILE) {
      specFile = resolve(process.env.SPEC_FILE);
    } else {
      // Run the existing generator in a temp directory, never overwrite an existing fixture.
      const generator = join(artifacts, "generate-petstore-large.py");
      await writeFile(
        generator,
        await readFile(join(root, "scripts/generate-petstore-large.py")),
      );
      await exec("python3", [generator]);
      specFile = join(artifacts, "petstore-large-10k.yaml");
    }
  } else if (process.env.DATASET && process.env.DATASET !== "small")
    throw new Error("DATASET must be small or large");

  const summaryPath = join(artifacts, "k6-summary.json");
  const k6 = spawn(
    "k6",
    [
      "run",
      ...(endurance
        ? ["--out", `json=${join(artifacts, "k6-samples.jsonl")}`]
        : []),
      join(root, "scripts/k6/lint-load.js"),
    ],
    {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        BENCHMARK_BASE_URL: base,
        BENCHMARK_SQL_URL: `http://127.0.0.1:${sqlPort}`,
        BENCHMARK_TOKEN: secret,
        BENCHMARK_AUTH: auth.token,
        RUN_ID: runId,
        BUNDLE_HASH: prepared.hash,
        ENGINE_ID: engineId,
        SPEC_FILE: specFile,
        SPEC_SMALL_FILE: smallSpecFile,
        DATASET: process.env.DATASET || "small",
        THINK_TIME: process.env.THINK_TIME || (docker ? "true" : "false"),
        BURST: burst ? "true" : "false",
        ALLOW_20_VUS: process.env.ALLOW_20_VUS || "false",
        ALLOW_50_VUS: process.env.ALLOW_50_VUS || "false",
        BENCHMARK_SUMMARY_PATH: summaryPath,
        VUS: process.env.VUS || "1",
        ITERATIONS: process.env.ITERATIONS || "3",
        ...(process.env.DURATION ? { DURATION: process.env.DURATION } : {}),
        ALLOW_10_VUS: process.env.ALLOW_10_VUS || "false",
      },
    },
  );
  loadGenerator = k6;
  if (safetyStop) k6.kill("SIGINT");
  let output = "";
  k6.stdout!.on("data", (chunk) => {
    output += chunk;
    process.stdout.write(chunk);
  });
  k6.stderr!.on("data", (chunk) => {
    output += chunk;
    process.stderr.write(chunk);
    if (traceStopRequested && !diagnosticStop) {
      for (const match of output.matchAll(
        /BENCHMARK_STOP_READY:([a-f0-9-]{36})/g,
      ))
        stoppedProjects.add(match[1]);
      if (stoppedProjects.size === Number(process.env.VUS || "1"))
        stopLoad(
          "Captured at least ten slow and ten fast jobs; all VUs verified and parked",
          false,
        );
    }
  });
  const exit = await new Promise<number | null>((done, reject) => {
    k6.on("error", reject);
    k6.on("exit", done);
  });
  // Preserve accepted work even if k6 times out or a latency threshold fails.
  const drainStartedAt = Date.now();
  const drainDeadline = drainStartedAt + 180000;
  let pendingJobs: Record<string, unknown>[] = [];
  do {
    const { rows } = await pool.query(
      `SELECT j.id,j.request_id,j.status FROM lint_jobs j JOIN projects p ON p.id=j.project_id
       WHERE p.workspace_id=$1 AND j.status IN ('queued','running')`,
      [workspace.id],
    );
    pendingJobs = rows;
    if (!rows.length) break;
    await sleep(1000);
  } while (Date.now() < drainDeadline);
  await writeFile(
    join(artifacts, "drain.json"),
    JSON.stringify(
      {
        startedAt: new Date(drainStartedAt).toISOString(),
        endedAt: new Date().toISOString(),
        pendingJobs,
      },
      null,
      2,
    ),
  );
  const measurementEndedAt = Date.now();
  clearInterval(sampler);
  await sampling;
  await dockerSampling;
  await writeFile(join(artifacts, "k6.log"), output);
  await writeFile(
    join(artifacts, "resources.json"),
    JSON.stringify(samples, null, 2),
  );
  await writeFile(
    join(artifacts, "queue-samples.json"),
    JSON.stringify(queueSamples, null, 2),
  );
  if (endurance) {
    const { rows } = await pool.query(storageSizeSql);
    storageSamples.push(rows[0]);
    await writeFile(
      join(artifacts, "storage-samples.json"),
      JSON.stringify(storageSamples, null, 2),
    );
  }
  const { rows: timings } = await pool.query(
    `SELECT j.id,j.request_id,j.project_id,j.spec_revision,j.generation,
    j.publication_mode,j.status,j.result_quality,j.attempt_count,j.engine_id,j.ruleset_version_id,v.bundle_hash,
    jsonb_array_length(j.result_raw_diagnostics) AS raw_diagnostic_count,
    jsonb_array_length(j.result_diagnostics) AS studio_diagnostic_count,
    octet_length(j.result_raw_diagnostics::text) AS raw_json_bytes,
    octet_length(j.result_diagnostics::text) AS studio_json_bytes,
    r.content_hash,j.lease_owner,j.last_error_code,j.created_at,j.available_at,j.started_at,j.finished_at,
    extract(epoch FROM (j.available_at-j.created_at))*1000 AS eligibility_delay_ms,
    extract(epoch FROM (j.started_at-j.available_at))*1000 AS eligible_to_claim_ms,
    extract(epoch FROM (j.finished_at-j.started_at))*1000 AS claimed_to_settlement_ms
    FROM lint_jobs j JOIN projects p ON p.id=j.project_id
    JOIN project_spec_revisions r ON r.project_id=j.project_id AND r.revision=j.spec_revision AND r.save_request_id=j.request_id
    JOIN ruleset_versions v ON v.id=j.ruleset_version_id
    WHERE p.workspace_id=$1 AND r.revision>1
    AND ($2::timestamptz IS NULL OR j.created_at >= $2)
    ORDER BY j.created_at,j.id`,
    [
      workspace.id,
      burst && measurementStartedAt !== undefined
        ? new Date(measurementStartedAt)
        : null,
    ],
  );
  await writeFile(
    join(artifacts, "job-timings.json"),
    JSON.stringify(timings, null, 2),
  );
  const { rows: jobs } = await pool.query(
    `SELECT publication_mode,status,result_quality,count(*)::int
    FROM lint_jobs WHERE project_id IN (SELECT id FROM projects WHERE workspace_id=$1)
    GROUP BY publication_mode,status,result_quality`,
    [workspace.id],
  );
  const peaks = children.map((child, i) => {
    const points = samples.filter((s) => s.pid === child.pid);
    return {
      process: i === 0 ? "backend" : "linter",
      pid: child.pid,
      samples: points.length,
      peakRssMiB: points.length
        ? Math.max(...points.map((s) => s.rssKiB / 1024))
        : null,
      maxSampledCpuLifetimePercent: points.length
        ? Math.max(...points.map((s) => s.cpuLifetimePercent))
        : null,
    };
  });
  await writeFile(
    join(artifacts, "run.json"),
    JSON.stringify(
      {
        runId,
        composeProject: project,
        node: docker
          ? (await compose("exec", "-T", "backend", "node", "--version")).trim()
          : process.version,
        harnessNode: process.version,
        measurement:
          measurementStartedAt === undefined
            ? null
            : {
                startedAt: new Date(measurementStartedAt).toISOString(),
                endedAt: new Date(measurementEndedAt).toISOString(),
                durationMs: measurementEndedAt - measurementStartedAt,
                // k6 counter rates include setup; use this window for useful throughput.
                verifiedPublications: JSON.parse(
                  await readFile(summaryPath, "utf8"),
                ).metrics.piscina_jobs_complete.count,
              },
        engineId,
        bundleHash: prepared.hash,
        versionId: version.id,
        dataset: process.env.DATASET || "small",
        docker,
        burst,
        saveTrace: Boolean(saveTrace),
        measurementErrors,
        consumers: docker ? 2 : 1,
        threads: 1,
        workerHeapMb: docker ? 768 : Number(env.APIORA_LINTER_WORKER_HEAP_MB),
        endurance,
        trace,
        diagnosticStop: diagnosticStop ?? null,
        safetyStop: safetyStop ?? null,
        jobRetriesFromPostgres: timings.reduce(
          (sum: number, job: { attempt_count: number }) =>
            sum + Math.max(0, job.attempt_count - 1),
          0,
        ),
        pollMs: Number(env.APIORA_LINTER_POLL_MS),
        vus: process.env.VUS || "1",
        jobsIncludingInitialProjectJobs: jobs,
        resources: peaks,
        k6Exit: exit,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      artifacts,
      composeProject: project,
      resources: peaks,
      k6Exit: exit,
    }),
  );

  // Optional, bounded read-only browser review of this isolated target. Never expose dev credentials.
  if (process.env.BENCHMARK_REVIEW === "true") {
    await writeFile(
      join(artifacts, "browser-session.json"),
      JSON.stringify({
        baseUrl: base,
        token: auth.token,
        projectId: timings[0]?.project_id,
      }),
      { mode: 0o600 },
    );
    console.log(`Browser review ready: ${artifacts}`);
    const deadline = Date.now() + 300000;

    while (Date.now() < deadline) {
      try {
        await readFile(join(artifacts, "review-complete"));
        break;
      } catch {
        await sleep(1000);
      }
    }
  }

  if (docker) {
    for (const service of containerServices) {
      await writeFile(
        join(artifacts, `${service}.log`),
        await compose("logs", "--no-color", "--no-log-prefix", service),
      );
      const { stdout } = await exec("docker", [
        "inspect",
        `${containerPrefix}${service}-1`,
      ]);
      // Inspect contains synthetic credentials; keep it private and do not publish it.
      await writeFile(join(artifacts, `${service}-inspect.json`), stdout, {
        mode: 0o600,
      });
    }
  }
  if (exit !== 0) {
    const summary: {
      metrics: Record<string, { thresholds?: Record<string, { ok: boolean }> }>;
    } = JSON.parse(await readFile(summaryPath, "utf8"));
    const failedThreshold = Object.values(summary.metrics).some((metric) =>
      Object.values(metric.thresholds ?? {}).some((threshold) => !threshold.ok),
    );
    if (!diagnosticStop || exit !== 105 || failedThreshold)
      throw new Error(`k6 failed (${exit}); inspect ${artifacts}`);
  }
} finally {
  clearInterval(sampler);
  await sampling;
  await new Promise<void>((done) =>
    sqlServer.listening ? sqlServer.close(() => done()) : done(),
  );

  if (docker) {
    // Drain only this run's applications before stopping its isolated dependencies.
    await compose("stop", "-t", "35", "backend", "linter-a", "linter-b").catch(
      () => {},
    );
    for (const service of containerServices)
      await writeFile(
        join(artifacts, `${service}.log`),
        await compose("logs", "--no-color", "--no-log-prefix", service),
      ).catch(() => {});
  }
  for (const child of children) child.kill("SIGTERM");

  await Promise.all(
    children.map(
      (child) =>
        new Promise<void>((done) => {
          if (child.exitCode !== null || child.signalCode !== null)
            return done();

          const timeout = setTimeout(() => child.kill("SIGKILL"), 35000);
          child.once("exit", () => {
            clearTimeout(timeout);
            done();
          });
        }),
    ),
  );
  await pool?.end();
  s3?.destroy();
  await compose("down"); // Deliberately retains this run's named volumes; never uses --volumes.
  console.log(
    `Benchmark artifacts: ${artifacts}; retained volumes project: ${project}`,
  );
}
