// Isolated, opt-in local environment for the Modeling save/lint review harness.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, openSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const root = resolve(import.meta.dirname, "..");
const req = createRequire(`${root}/apps/backend/package.json`);
const { parse } = req("dotenv");
const env = {
  ...parse(readFileSync(`${root}/apps/backend/.env`)),
  ...parse(readFileSync(`${root}/apps/backend/.env.secrets`)),
  ...process.env,
};
if (process.argv[2] === "stop") {
  const directory = process.argv[3];
  if (!/^\/tmp\/apiora-modeling-review-[a-f0-9]{32}$/.test(directory ?? ""))
    throw new Error("Review directory required");
  const state = JSON.parse(readFileSync(`${directory}/state.json`, "utf8"));
  if (
    !/^modeling_review_[a-f0-9]{32}$/.test(state.dbName) ||
    !/^modeling-review-[a-f0-9]{32}$/.test(state.bucket)
  )
    throw new Error("Invalid review resources");
  for (const [kind, pid] of [
    ["backend", state.backendPid],
    ["worker", state.workerPid],
  ]) {
    try {
      process.kill(pid, 0);
      const started = execFileSync("ps", ["-p", String(pid), "-o", "lstart="], {
        encoding: "utf8",
      }).trim();
      if (!state.processStarts?.[kind] || started !== state.processStarts[kind])
        throw new Error(
          "Review PID identity changed; refusing to signal an unrelated process",
        );
      process.kill(pid, "SIGTERM");
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const url = new URL(state.databaseUrl);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    throw new Error("Review only allows local Postgres");
  url.pathname = "/postgres";
  const pool = new (req("pg").Pool)({ connectionString: url.toString() });
  await pool.query(`DROP DATABASE IF EXISTS "${state.dbName}" WITH (FORCE)`);
  await pool.end();
  const {
    S3Client,
    ListObjectsV2Command,
    DeleteObjectsCommand,
    DeleteBucketCommand,
  } = req("@aws-sdk/client-s3");
  const endpoint = env.APIORA_S3_ENDPOINT || "http://localhost:8333";
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(endpoint).hostname))
    throw new Error("Review only allows local S3");
  const client = new S3Client({
    endpoint,
    region: env.APIORA_S3_REGION || "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.APIORA_S3_ACCESS_KEY_ID || "test",
      secretAccessKey: env.APIORA_S3_SECRET_ACCESS_KEY || "test",
    },
  });
  try {
    for (;;) {
      const page = await client.send(
        new ListObjectsV2Command({ Bucket: state.bucket }),
      );
      if (!page.Contents?.length) break;
      await client.send(
        new DeleteObjectsCommand({
          Bucket: state.bucket,
          Delete: { Objects: page.Contents.map(({ Key }) => ({ Key })) },
        }),
      );
    }
    await client.send(new DeleteBucketCommand({ Bucket: state.bucket }));
  } finally {
    client.destroy();
  }
  process.stdout.write(
    "Stopped the isolated review API/worker and removed their test database/bucket.\n",
  );
  process.exit(0);
}
if (process.argv[2] !== "start")
  throw new Error(
    "Usage: node scripts/modeling-review-environment.mjs start | stop /tmp/apiora-modeling-review-<id>",
  );
const original = new URL(env.DATABASE_URL);
if (!["localhost", "127.0.0.1", "[::1]"].includes(original.hostname))
  throw new Error("Review only allows local Postgres");
const id = randomUUID().replaceAll("-", "");
const directory = `/tmp/apiora-modeling-review-${id}`;
mkdirSync(directory, { mode: 0o700 });
const dbName = `modeling_review_${id}`;
const { Pool } = req("pg");
const admin = new Pool({ connectionString: original.toString() });
await admin.query(`CREATE DATABASE "${dbName}"`);
await admin.end();
original.pathname = `/${dbName}`;
const pool = new Pool({ connectionString: original.toString() });
const { drizzle } = req("drizzle-orm/node-postgres");
const { migrate } = req("drizzle-orm/node-postgres/migrator");
await migrate(drizzle(pool), {
  migrationsFolder: `${root}/apps/backend/drizzle`,
});
const { S3Client, CreateBucketCommand } = req("@aws-sdk/client-s3");
const endpoint = env.APIORA_S3_ENDPOINT || "http://localhost:8333";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(endpoint).hostname))
  throw new Error("Review only allows local S3");
const bucket = `modeling-review-${id}`;
const s3 = new S3Client({
  endpoint,
  region: env.APIORA_S3_REGION || "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: env.APIORA_S3_ACCESS_KEY_ID || "test",
    secretAccessKey: env.APIORA_S3_SECRET_ACCESS_KEY || "test",
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});
await s3.send(new CreateBucketCommand({ Bucket: bucket }));
s3.destroy();
const ruleset = `${directory}/ruleset.yaml`;
writeFileSync(
  ruleset,
  'rules:\n  review-property-description:\n    description: Review properties need descriptions\n    severity: warn\n    given: "$..properties.*"\n    then:\n      field: description\n      function: truthy\n',
);
const workspaceId = randomUUID();
const email = `modeling-review-${id}@example.test`;
const password = randomUUID();
const passwordHash = await req("bcrypt").hash(password, 10);
await pool.query(
  "insert into workspaces (id,name,slug,email,password_hash) values ($1,$2,$3,$4,$5)",
  [
    workspaceId,
    `Modeling Review ${id}`,
    `modeling-review-${id}`,
    email,
    passwordHash,
  ],
);
await pool.end();
const { ENGINE_ID: engineId } = await import(
  pathToFileURL(`${root}/apps/linter/dist/engine.js`).href
);
const shared = {
  ...env,
  DATABASE_URL: original.toString(),
  NODE_ENV: "test",
  APIORA_S3_BUCKET: bucket,
  APIORA_S3_ENDPOINT: endpoint,
  APIORA_S3_REGION: env.APIORA_S3_REGION || "us-east-1",
  APIORA_S3_ACCESS_KEY_ID: env.APIORA_S3_ACCESS_KEY_ID || "test",
  APIORA_S3_SECRET_ACCESS_KEY: env.APIORA_S3_SECRET_ACCESS_KEY || "test",
  APIORA_STORAGE_ROOT: `${directory}/storage`,
  APIORA_RULESET_PATH: ruleset,
  APIORA_LINTER_ENGINE_ID: engineId,
  APIORA_LINTER_SHADOW_PROJECT_IDS: "",
  APIORA_S3_PROJECT_IDS: "",
  CORS_ORIGINS: "http://localhost:4200,http://127.0.0.1:4200",
  PORT: "3107",
};
delete shared.APIORA_LINT_RULESET_VERSION_ID;
const backend = spawn(process.execPath, ["dist/src/main.js"], {
  cwd: `${root}/apps/backend`,
  env: shared,
  stdio: [
    "ignore",
    openSync(`${directory}/backend.log`, "a"),
    openSync(`${directory}/backend.log`, "a"),
  ],
  detached: true,
});
backend.unref();
const worker = spawn(
  process.execPath,
  [
    "--import",
    `${root}/scripts/k6/trace-pipeline.mjs`,
    "dist/main.js",
    "--consume",
  ],
  {
    cwd: `${root}/apps/linter`,
    env: { ...shared, BENCHMARK_TRACE_FILE: `${directory}/trace.jsonl` },
    stdio: [
      "ignore",
      openSync(`${directory}/worker.log`, "a"),
      openSync(`${directory}/worker.log`, "a"),
    ],
    detached: true,
  },
);
worker.unref();
let ready = false;
for (let index = 0; index < 60; index++) {
  try {
    const res = await fetch("http://127.0.0.1:3107/v1/health/ready");
    if (res.ok) {
      ready = true;
      break;
    }
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!ready)
  throw new Error(`Review API not ready. Inspect ${directory}/backend.log`);
const login = await fetch("http://127.0.0.1:3107/v1/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) throw new Error(`Review login failed: ${login.status}`);
const { token } = await login.json();
writeFileSync(
  `${directory}/state.json`,
  JSON.stringify({
    directory,
    dbName,
    bucket,
    databaseUrl: original.toString(),
    workspaceId,
    token,
    backendPid: backend.pid,
    workerPid: worker.pid,
    api: "http://127.0.0.1:3107",
    engineId,
    processStarts: {
      backend: execFileSync(
        "ps",
        ["-p", String(backend.pid), "-o", "lstart="],
        { encoding: "utf8" },
      ).trim(),
      worker: execFileSync("ps", ["-p", String(worker.pid), "-o", "lstart="], {
        encoding: "utf8",
      }).trim(),
    },
  }),
  { mode: 0o600 },
);
// The private state path is printed for the caller; no credentials are logged.
process.stdout.write(
  JSON.stringify({
    directory,
    backendPid: backend.pid,
    workerPid: worker.pid,
    ready,
    isolatedDatabase: true,
    isolatedBucket: true,
  }) + "\n",
);
