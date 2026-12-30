import assert from "node:assert/strict";
import { test } from "node:test";

import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
  utimesSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  developmentEnvironment,
  engineInputHash,
  engineInputs,
} from "./dev.mts";

const engineId = `spectral-piscina-v1:${"a".repeat(64)}`;
const files = {
  DATABASE_URL: "postgresql://localhost/apiora_test",
  JWT_SECRET: "test-only-secret-with-at-least-32-characters",
  ADMIN_EMAIL: "admin@example.test",
  ADMIN_PASSWORD_HASH: "$2b$10$" + "a".repeat(53),
  DEFAULT_RULESET_REPO_URL: "https://example.test/rules.git",
  APIORA_LINTER_ENGINE_ID: `spectral-piscina-v1:${"b".repeat(64)}`,
};

test("uses the executable identity instead of stale local files and shares backend S3 defaults", () => {
  const env = developmentEnvironment(engineId, files, {});
  assert.equal(env.APIORA_LINTER_ENGINE_ID, engineId);
  assert.equal(env.APIORA_S3_ENDPOINT, "http://localhost:8333");
  assert.equal(env.APIORA_S3_BUCKET, "apiora-dev");
  assert.equal(env.APIORA_S3_ACCESS_KEY_ID, "test");
});

test("preserves explicit isolated database and S3 configuration", () => {
  const env = developmentEnvironment(engineId, files, {
    DATABASE_URL: "postgresql://localhost/isolated",
    APIORA_S3_BUCKET: "isolated",
    APIORA_LINTER_ENGINE_ID: engineId,
  });
  assert.equal(env.DATABASE_URL, "postgresql://localhost/isolated");
  assert.equal(env.APIORA_S3_BUCKET, "isolated");
});

test("refuses an incompatible explicitly supplied engine before starting apps", () => {
  assert.throws(
    () =>
      developmentEnvironment(engineId, files, {
        APIORA_LINTER_ENGINE_ID: files.APIORA_LINTER_ENGINE_ID,
      }),
    /does not match the built linter/,
  );
});

test("does not enable local defaults in production", () => {
  assert.throws(
    () => developmentEnvironment(engineId, files, { NODE_ENV: "production" }),
    /local-only/,
  );
});

test("restart guard ignores timestamp-only writes and detects changed engine bytes", () => {
  const dir = mkdtempSync(join(tmpdir(), "apiora-dev-guard-"));
  const path = join(dir, "engine.ts");
  try {
    writeFileSync(path, "original");
    const initial = engineInputHash(dir);
    utimesSync(path, new Date(), new Date());
    assert.equal(engineInputHash(dir), initial);
    writeFileSync(path, "changed");
    assert.notEqual(engineInputHash(dir), initial);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("restart guard includes explicit lockfiles and Node configuration", () => {
  const dir = mkdtempSync(join(tmpdir(), "apiora-dev-config-"));
  try {
    for (const name of ["pnpm-lock.yaml", "pnpm-workspace.yaml", ".nvmrc"]) {
      const path = join(dir, name);
      writeFileSync(path, "original");
      const initial = engineInputHash(path);
      writeFileSync(path, "changed");
      assert.notEqual(engineInputHash(path), initial);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

for (const scenario of [
  "success",
  "failure",
  "signal",
  "source",
  "config",
  "artifact",
  "interrupt",
  "stubborn",
] as const) {
  test(
    `real dev lifecycle: ${scenario}`,
    { timeout: 10000, skip: process.platform === "win32" },
    async (t) => {
      const directory = mkdtempSync(join(tmpdir(), "apiora-dev-process-"));
      const source = join(directory, "apps/linter/src/engine.ts");
      const config = join(directory, "apps/linter/tsconfig.json");
      const artifact = join(directory, "apps/linter/dist/engine-version.json");
      for (const path of [source, config, artifact]) {
        mkdirSync(join(path, ".."), { recursive: true });
        writeFileSync(path, "original");
      }
      const pidsPath = join(directory, "pids.jsonl");
      const app = join(directory, "app.cjs");
      writeFileSync(
        app,
        `
      const { appendFileSync } = require('node:fs');
      const { spawn } = require('node:child_process');
      const mode = process.argv[2];
      appendFileSync(${JSON.stringify(pidsPath)}, JSON.stringify(process.pid)+'\\n');
      if (mode === 'success') process.exit(0);
      if (mode === 'failure') process.exit(7);
      if (mode === 'signal') process.kill(process.ppid, 'SIGKILL');
      if (mode === 'stubborn') spawn(process.execPath, [__filename, 'grandchild'], {stdio:'inherit'});
      process.on('SIGTERM', () => { if (!['stubborn','grandchild'].includes(mode)) process.exit(0); });
      setInterval(() => {}, 1000);
    `,
      );
      // Make the orchestrator the direct parent even when /bin/sh forks (dash).
      const prefix = scenario === "signal" ? "exec " : "";
      const runner = join(directory, "runner.mts");
      writeFileSync(
        runner,
        `
      import {runDevelopment, engineInputs} from ${JSON.stringify(pathToFileURL(join(import.meta.dirname, "dev.mts")).href)};
      process.exitCode = await runDevelopment(process.env, {
        cwd: ${JSON.stringify(directory)},
        inputs: engineInputs(${JSON.stringify(directory)}),
        shutdownMs: 300,
        commands: [['test', ${JSON.stringify(`${prefix}${quote(process.execPath)} ${quote(app)} ${scenario}`)}]],
      });
    `,
      );
      const child = spawn(process.execPath, [runner], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stderr = "";
      child.stdout.on("data", (chunk) => {
        stderr += String(chunk);
      });
      child.stderr.on("data", (chunk) => {
        stderr += String(chunk);
      });
      const exited = new Promise<number | null>((done, reject) => {
        child.once("error", reject);
        child.once("exit", (code) => done(code));
      });
      const pids = () =>
        existsSync(pidsPath)
          ? readFileSync(pidsPath, "utf8")
              .trim()
              .split("\n")
              .filter(Boolean)
              .map(Number)
          : [];
      t.after(async () => {
        if (child.exitCode === null && child.signalCode === null)
          child.kill("SIGKILL");
        for (const pid of pids())
          if (alive(pid)) {
            try {
              process.kill(pid, "SIGKILL");
            } catch {
              /* Already stopped. */
            }
          }
        await exited.catch(() => {});
        rmSync(directory, { recursive: true, force: true });
      });
      const deadline = Date.now() + 5000;
      while (
        pids().length < (scenario === "stubborn" ? 2 : 1) &&
        Date.now() < deadline
      )
        await sleep(20);
      assert.ok(pids().length > 0, stderr);
      if (scenario === "source") writeFileSync(source, "changed");
      if (scenario === "config") writeFileSync(config, "changed");
      if (scenario === "artifact") writeFileSync(artifact, "changed");
      if (scenario === "interrupt" || scenario === "stubborn")
        child.kill("SIGINT");
      const code = await exited;
      assert.equal(
        code,
        ["success", "interrupt", "stubborn"].includes(scenario) ? 0 : 1,
        stderr,
      );
      const stopped = Date.now() + 2000;
      while (pids().some(alive) && Date.now() < stopped) await sleep(20);
      assert.ok(
        pids().every((pid) => !alive(pid)),
        `persistent children: ${pids().filter(alive)}`,
      );
    },
  );
}
