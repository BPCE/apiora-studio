import { SHADOW_ENGINE_ID_PATTERN } from "@apiora/lint-persistence";
import { availableParallelism } from "node:os";
import { readFileSync } from "node:fs";

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const integer = (
    name: string,
    fallback: number,
    min: number,
    max: number,
  ) => {
    const value = Number(env[name] ?? fallback);

    if (!Number.isSafeInteger(value) || value < min || value > max)
      throw new Error(`Invalid ${name}`);

    return value;
  };

  if (Number(process.versions.node.split(".")[0]) !== 24)
    throw new Error("Node.js 24 required");

  const workerHeapMb = integer("APIORA_LINTER_WORKER_HEAP_MB", 256, 64, 2048);
  let cpuBudget = availableParallelism();

  try {
    const [quota, period] = readFileSync("/sys/fs/cgroup/cpu.max", "utf8")
      .trim()
      .split(/\s+/);

    if (quota !== "max" && Number(quota) > 0 && Number(period) > 0)
      cpuBudget = Math.min(
        cpuBudget,
        Math.max(1, Math.floor(Number(quota) / Number(period))),
      );
  } catch {
    /* cgroup v2 is absent on developer machines; availableParallelism still bounds affinity. */
  }

  const memoryLimit = process.constrainedMemory();
  // Reserve parent memory and some native overhead; actual pod RSS must still be measured.
  const memoryBudget = memoryLimit
    ? Math.floor((memoryLimit / 1024 / 1024 - 128) / (workerHeapMb + 64))
    : cpuBudget;

  if (memoryBudget < 1)
    throw new Error("Insufficient memory for configured worker heap");

  const endpoint = env.APIORA_S3_ENDPOINT;

  if (endpoint && !["http:", "https:"].includes(new URL(endpoint).protocol))
    throw new Error("Invalid APIORA_S3_ENDPOINT");

  const bucket = env.APIORA_S3_BUCKET;

  if (!bucket || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket))
    throw new Error("Invalid APIORA_S3_BUCKET");

  const pathStyle = env.APIORA_S3_FORCE_PATH_STYLE ?? "true";

  if (!["true", "false"].includes(pathStyle))
    throw new Error("Invalid APIORA_S3_FORCE_PATH_STYLE");

  const accessKeyId = env.APIORA_S3_ACCESS_KEY_ID;
  const secretAccessKey = env.APIORA_S3_SECRET_ACCESS_KEY;

  if (!!accessKeyId !== !!secretAccessKey)
    throw new Error("Incomplete S3 credentials");

  return {
    bucket,
    s3: {
      endpoint,
      region: env.APIORA_S3_REGION ?? "us-east-1",
      forcePathStyle: pathStyle === "true",
      credentials:
        accessKeyId && secretAccessKey
          ? { accessKeyId, secretAccessKey }
          : undefined,
      maxAttempts: 2,
    },
    threads: integer(
      "APIORA_LINTER_THREADS",
      1,
      1,
      Math.min(cpuBudget, memoryBudget),
    ),
    maxQueue: integer("APIORA_LINTER_MAX_QUEUE", 0, 0, 32),
    taskTimeoutMs: integer("APIORA_LINTER_TASK_TIMEOUT_MS", 30000, 1, 300000),
    shutdownMs: integer("APIORA_LINTER_SHUTDOWN_MS", 30000, 1, 300000),
    maxSnapshotBytes: integer(
      "APIORA_LINTER_MAX_SNAPSHOT_BYTES",
      8 * 1024 * 1024,
      1,
      64 * 1024 * 1024,
    ),
    maxBundleBytes: integer(
      "APIORA_LINTER_MAX_BUNDLE_BYTES",
      8 * 1024 * 1024,
      1,
      64 * 1024 * 1024,
    ),
    cacheEntries: integer("APIORA_LINTER_CACHE_ENTRIES", 4, 1, 32),
    maxTasksPerWorker: integer("APIORA_LINTER_RECYCLE_TASKS", 200, 1, 10000),
    maxVersionsPerWorker: integer("APIORA_LINTER_RECYCLE_VERSIONS", 16, 1, 256),
    workerHeapMb,
  };
}

export type LinterConfig = ReturnType<typeof readConfig>;

export function readConsumerConfig(env: NodeJS.ProcessEnv = process.env) {
  const engineId =
    env.APIORA_LINTER_ENGINE_ID ?? env.APIORA_LINTER_SHADOW_ENGINE_ID;
  const number = (name: string, fallback: number) => {
    const value = Number(env[name] ?? fallback);

    if (!Number.isSafeInteger(value) || value < 1 || value > 300000)
      throw new Error(`Invalid ${name}`);

    return value;
  };

  if (
    !env.DATABASE_URL ||
    !["postgres:", "postgresql:"].includes(new URL(env.DATABASE_URL).protocol)
  )
    throw new Error("DATABASE_URL required for lint consumer");

  if (!engineId || !SHADOW_ENGINE_ID_PATTERN.test(engineId))
    throw new Error(
      "APIORA_LINTER_ENGINE_ID (or observation identity) required",
    );

  const leaseMs = number("APIORA_LINTER_LEASE_MS", 30000);
  const pollMs = number("APIORA_LINTER_POLL_MS", 1000);
  const backoffMs = number("APIORA_LINTER_BACKOFF_MS", 1000);
  const maxBackoffMs = number("APIORA_LINTER_MAX_BACKOFF_MS", 60000);

  if (maxBackoffMs < backoffMs) throw new Error("Invalid backoff limits");

  return {
    databaseUrl: env.DATABASE_URL,
    engineId,
    leaseMs,
    pollMs,
    backoffMs,
    maxBackoffMs,
  };
}

export type ConsumerConfig = ReturnType<typeof readConsumerConfig>;
