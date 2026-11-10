import { mkdtemp, mkdir, readFile, writeFile, cp, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { it, expect } from "vitest";
import { engineFingerprint, writeEngineVersion } from "../build.js";

import type * as EngineModule from "../src/engine.js";

// Load the compiled distribution while checking its API against source types.
const { executionEngineId, ENGINE_ID } = (await import(
  new URL("../dist/engine.js", import.meta.url).href
)) as typeof EngineModule;

it("identifies actual engine inputs without paths or timestamps", () => {
  const a = engineFingerprint([
    ["code", "v1"],
    ["lockfile", "spectral@1"],
  ]);
  expect(
    engineFingerprint([
      ["lockfile", "spectral@1"],
      ["code", "v1"],
    ]),
  ).toBe(a);
  expect(
    engineFingerprint([
      ["code", "v2"],
      ["lockfile", "spectral@1"],
    ]),
  ).not.toBe(a);
  expect(
    engineFingerprint([
      ["code", "v1"],
      ["lockfile", "spectral@2"],
    ]),
  ).not.toBe(a);
  const id = executionEngineId(a, "24.15.0", "snapshot-local-v1");
  expect(executionEngineId(a, "24.15.0", "snapshot-local-v2")).not.toBe(id);
  expect(executionEngineId(a, "24.16.0", "snapshot-local-v1")).not.toBe(id);
  expect(ENGINE_ID).toMatch(/^spectral-piscina-v1:[a-f0-9]{64}$/);
});

it("stamps two relocated copies identically and detects changed compiled code or lockfile", async () => {
  // Keep the test copies under the app so normal Node resolution finds the same installed workspace dependencies.
  const root = await mkdtemp(resolve(".engine-test-"));
  try {
    const lock = join(root, "pnpm-lock.yaml");
    await writeFile(lock, await readFile("../../pnpm-lock.yaml"));
    const directories = [join(root, "a"), join(root, "b")];
    for (const dir of directories) {
      await mkdir(dir);
      await cp("dist", join(dir, "dist"), { recursive: true });
      await cp("package.json", join(dir, "package.json"));
    }
    const a = writeEngineVersion(directories[0]!, lock);
    expect(writeEngineVersion(directories[1]!, lock)).toBe(a);
    await writeFile(
      join(directories[1]!, "dist/worker.js"),
      "// incompatible worker",
    );
    expect(writeEngineVersion(directories[1]!, lock)).not.toBe(a);
    await writeFile(lock, "different dependency graph");
    expect(writeEngineVersion(directories[0]!, lock)).not.toBe(a);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
