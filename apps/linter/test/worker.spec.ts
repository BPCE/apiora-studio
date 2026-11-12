import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Piscina } from "piscina";
import { beforeAll, afterAll, it, expect } from "vitest";
import { prepareRulesetBundle, lintOpenApiContent } from "@apiora/oas-spectral";
import { objectHash } from "@apiora/lint-storage";
import { filterStudioLintDiagnostics } from "@apiora/oas-diagnostics";
import { businessReferenceCases } from "../../../packages/oas-spectral/fixtures/business-reference-cases.js";
import { readConfig } from "../src/config.js";
import type { WorkerTask, LintResult } from "../src/model.js";

let root: string;
let pool: Piscina<WorkerTask, LintResult>;
const config = readConfig({
  APIORA_S3_BUCKET: "apiora-test",
  APIORA_LINTER_CACHE_ENTRIES: "1",
});

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "apiora-piscina-test-"));
  pool = new Piscina({
    filename: resolve("dist/worker.js"),
    minThreads: 1,
    maxThreads: 1,
    maxQueue: 1,
    concurrentTasksPerWorker: 1,
    workerData: config,
  });
  await pool.run({} as WorkerTask, { name: "probe" });
});

afterAll(async () => {
  await pool?.destroy();
  if (root) await rm(root, { recursive: true, force: true });
});

async function bundle(message: string, code?: string) {
  await writeFile(
    join(root, "ruleset.yaml"),
    "extends: ./custom.mjs\nrules: {}\n",
  );
  await writeFile(
    join(root, "custom.mjs"),
    `export default {rules:{test:{given:'$',then:{function: ${code ?? `() => [{message:${JSON.stringify(message)}}]`}}}}};`,
  );
  return prepareRulesetBundle(root, "ruleset.yaml");
}

function task(
  bundle: { bytes: Uint8Array; hash: string },
  content = "openapi: 3.0.3\ninfo: {title: Test, version: 1.0.0}\npaths: {}\n",
): WorkerTask {
  const snapshot = Buffer.from(content);
  return {
    snapshot,
    snapshotHash: objectHash(snapshot),
    bundle: bundle.bytes,
    bundleHash: bundle.hash,
    bundleContentHash: objectHash(bundle.bytes),
  };
}

it("uses the same real worker across A → B → A, bounds its cache, and reuses compiled rules", async () => {
  const a = await bundle("A"),
    b = await bundle("B");
  const results = [];
  for (const value of [a, a, b, a]) results.push(await pool.run(task(value)));
  expect(results.map((r) => r.raw[0]?.message)).toEqual(["A", "A", "B", "A"]);
  expect(new Set(results.map((r) => r.threadId)).size).toBe(1);
  expect(results.every((r) => r.threadId > 0 && r.cacheSize === 1)).toBe(true);
  expect(results.map((r) => r.cacheHit)).toEqual([false, true, false, false]);
});

it("matches all six Business references exactly before and after Studio filtering, without contract contamination", async () => {
  const built = await prepareRulesetBundle(
    resolve("../../packages/oas-spectral"),
    "fixtures/business-bpce/ruleset.yaml",
  );
  const rulesetPath = join(root, "business.json");
  await writeFile(rulesetPath, built.bytes);
  const values = Object.values(businessReferenceCases);
  for (const content of [...values, ...values.toReversed()]) {
    const expected = await lintOpenApiContent(content, {
      attachPositions: false,
      rulesetRef: { kind: "bundle", path: rulesetPath, hash: built.hash },
    });
    const actual = await pool.run(task(built, content));
    expect(actual.quality).toBe("complete");
    expect(actual.raw).toEqual(expected);
    expect(actual.studio).toEqual(filterStudioLintDiagnostics(expected));
  }
}, 90000);

it("rejects corrupt inputs and manifests without poisoning later tasks", async () => {
  const a = await bundle("A");
  await expect(
    pool.run({ ...task(a), snapshotHash: "0".repeat(64) }),
  ).rejects.toThrow("SHA-256");
  await expect(
    pool.run({ ...task(a), bundleHash: "0".repeat(64) }),
  ).rejects.toThrow("manifest/hash");
  expect((await pool.run(task(a))).raw[0]?.message).toBe("A");
});

it("interrupts a CPU loop, replaces the worker, and recovers after an unexpected worker exit", async () => {
  const before = (await pool.run(task(await bundle("before")))).threadId;
  const hanging = await bundle("", "() => { while(true) {} }");
  await expect(
    pool.run(task(hanging), { signal: AbortSignal.timeout(1000) }),
  ).rejects.toThrow(/abort/i);
  const normal = await bundle("after");
  const after = await pool.run(task(normal));
  expect(after.threadId).not.toBe(before);
  const crash = await bundle("", "() => { process.exit(23); }");
  await expect(pool.run(task(crash))).rejects.toThrow(/exit|worker/i);
  expect((await pool.run(task(normal))).raw[0]?.message).toBe("after");
}, 45000);

it("forbids network calls inside ruleset functions", async () => {
  const value = await bundle(
    "",
    'async () => { try { await fetch("http://127.0.0.1:9"); } catch(error) { return [{message:error.message}]; } }',
  );
  expect((await pool.run(task(value))).raw[0]?.message).toBe(
    "Network forbidden in lint worker",
  );
});

it("marks workers for recycling after a bounded number of tasks and versions", async () => {
  const small = new Piscina<WorkerTask, LintResult>({
    filename: resolve("dist/worker.js"),
    minThreads: 1,
    maxThreads: 1,
    workerData: { ...config, maxTasksPerWorker: 2, maxVersionsPerWorker: 2 },
  });
  try {
    const a = await bundle("A"),
      b = await bundle("B");
    expect((await small.run(task(a))).recycle).toBe(false);
    expect((await small.run(task(b))).recycle).toBe(true);
  } finally {
    await small.destroy();
  }
}, 30000);

it("marks an exception in a rule as degraded while preserving the legacy diagnostics", async () => {
  const broken = await bundle(
    "",
    "() => { throw new Error('rule exploded'); }",
  );
  const file = join(root, "broken.json");
  await writeFile(file, broken.bytes);
  const input = task(broken);
  const result = await pool.run(input);
  expect(result.quality).toBe("degraded");
  expect(result.raw.some((d) => d.code === "spectral-ruleset-runtime")).toBe(
    true,
  );
  expect(result.raw).toEqual(
    await lintOpenApiContent(Buffer.from(input.snapshot).toString("utf8"), {
      attachPositions: false,
      rulesetRef: { kind: "bundle", path: file, hash: broken.hash },
    }),
  );
  expect((await pool.run(task(await bundle("recovered")))).quality).toBe(
    "complete",
  );
});
