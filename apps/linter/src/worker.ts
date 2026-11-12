import { isMainThread, threadId } from "node:worker_threads";
import { Socket } from "node:net";
import { parse } from "yaml";
import { workerData } from "piscina";
import { objectHash } from "@apiora/lint-storage";
import {
  loadRulesetBundle,
  lintOpenApiWithRulesetResult,
} from "@apiora/oas-spectral";
import { filterStudioLintDiagnostics } from "@apiora/oas-diagnostics";
import { RESOLVER_POLICY_ID } from "./model.js";
import { ENGINE_ID } from "./engine.js";
import type { WorkerTask, LintResult, WorkerLimits } from "./model.js";

if (isMainThread) throw new Error("Spectral worker cannot run on main thread");
// Ruleset imports use the verified virtual FS. Document resources are not supplied in this lot.
Socket.prototype.connect = function () {
  throw new Error("Network forbidden in lint worker");
};
globalThis.fetch = async () => {
  throw new Error("Network forbidden in lint worker");
};
const limits = workerData as WorkerLimits;
const cache = new Map<
  string,
  {
    transportHash: string;
    ruleset: Awaited<ReturnType<typeof loadRulesetBundle>>;
  }
>();
const seen = new Set<string>();
let tasks = 0;

export function probe() {
  return { threadId, engineId: ENGINE_ID };
}

export default async function lint(task: WorkerTask): Promise<LintResult> {
  if (
    task.snapshot.length > limits.maxSnapshotBytes ||
    task.bundle.length > limits.maxBundleBytes
  )
    throw new Error("Worker input exceeds limit");

  if (
    objectHash(task.snapshot) !== task.snapshotHash ||
    objectHash(task.bundle) !== task.bundleContentHash
  )
    throw new Error("Worker input SHA-256 mismatch");

  const key = `${ENGINE_ID}:${RESOLVER_POLICY_ID}:${task.bundleHash}`;
  let compiled = cache.get(key);
  const cacheHit = !!compiled;

  if (compiled && compiled.transportHash !== task.bundleContentHash)
    throw new Error("Different bytes for the same bundle identity");

  if (!compiled) {
    compiled = {
      transportHash: task.bundleContentHash,
      ruleset: await loadRulesetBundle(task.bundle, task.bundleHash),
    };
    seen.add(key);
  }

  cache.delete(key);
  cache.set(key, compiled);

  while (cache.size > limits.cacheEntries)
    cache.delete(cache.keys().next().value!);

  const content = new TextDecoder("utf-8", { fatal: true }).decode(
    task.snapshot,
  );
  // Until immutable document resources are supplied, never resolve references from the host or network.
  const visited = new WeakSet<object>();
  const checkReferences = (value: unknown): void => {
    if (!value || typeof value !== "object" || visited.has(value)) return;

    visited.add(value);
    const object = value as Record<string, unknown>;

    if (typeof object.$ref === "string" && !object.$ref.startsWith("#"))
      throw new Error(
        "External OpenAPI references require immutable document resources",
      );

    for (const child of Object.values(object)) checkReferences(child);
  };
  checkReferences(parse(content));
  const analysis = await lintOpenApiWithRulesetResult(
    content,
    compiled.ruleset,
    {
      attachPositions: false,
    },
  );
  tasks++;
  return {
    quality: analysis.quality,
    raw: analysis.diagnostics,
    studio: filterStudioLintDiagnostics(analysis.diagnostics),
    threadId,
    engineId: ENGINE_ID,
    cacheHit,
    cacheSize: cache.size,
    recycle:
      tasks >= limits.maxTasksPerWorker ||
      seen.size >= limits.maxVersionsPerWorker,
  };
}
