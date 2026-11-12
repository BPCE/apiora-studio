import assert from "node:assert/strict";
import { test } from "node:test";

import { mkdtempSync, rmSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { developmentEnvironment, engineInputHash } from "./dev.mts";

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
