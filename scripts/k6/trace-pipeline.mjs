// Temporary benchmark preload. Never enabled by application or production entry points.
import { appendFileSync, writeFileSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { GCProfiler } from "node:v8";
import { Session } from "node:inspector";
import { AsyncLocalStorage } from "node:async_hooks";
import { performance, PerformanceObserver } from "node:perf_hooks";
import { isMainThread, threadId, MessagePort } from "node:worker_threads";

const traceFile = process.env.BENCHMARK_TRACE_FILE;
if (!traceFile) throw new Error("BENCHMARK_TRACE_FILE required");
const appRequire = createRequire(
  new URL("../../apps/linter/package.json", import.meta.url),
);
const spectralRequire = createRequire(
  appRequire.resolve("@apiora/oas-spectral"),
);
const stringify = JSON.stringify;
const context = new AsyncLocalStorage();
const memory = () => {
  const { rss, heapUsed, heapTotal, external, arrayBuffers } =
    process.memoryUsage();
  return { rss, heapUsed, heapTotal, external, arrayBuffers };
};
const cpu = () => process.threadCpuUsage();
function record(event, data = {}) {
  appendFileSync(
    traceFile,
    stringify({
      event,
      pid: process.pid,
      threadId,
      time: new Date().toISOString(),
      origin: performance.timeOrigin,
      now: performance.now(),
      ...data,
    }) + "\n",
  );
}
function span(store, phase, start, threadCpu, extra = {}) {
  const used = process.threadCpuUsage(threadCpu);
  record("phase", {
    jobId: store?.jobId ?? null,
    snapshotHash: store?.snapshotHash ?? null,
    phase,
    start,
    end: performance.now(),
    cpuUserUs: used.user,
    cpuSystemUs: used.system,
    ...extra,
  });
}
record("observer-start", { main: isMainThread, memory: memory() });
const gc = new PerformanceObserver((entries) => {
  const values = entries.getEntries();
  if (values.length)
    record("gc", {
      entries: values.map((entry) => ({
        start: entry.startTime,
        duration: entry.duration,
        kind: entry.detail?.kind,
      })),
    });
});
if (isMainThread) gc.observe({ entryTypes: ["gc"] });
function flushGc() {
  const values = gc.takeRecords();
  if (values.length)
    record("gc", {
      entries: values.map((entry) => ({
        start: entry.startTime,
        duration: entry.duration,
        kind: entry.detail?.kind,
      })),
    });
}

if (isMainThread) {
  // Resolve the exact ESM classes used by the application, not their separate CJS builds.
  const { LintConsumer } = await import("../../apps/linter/dist/consumer.js");
  const { Linter } = await import("../../apps/linter/dist/linter.js");
  const { LintJobAdapter } =
    await import("../../packages/lint-persistence/dist/index.js");
  const { Piscina } = appRequire("piscina");
  const { S3Client } = appRequire("@aws-sdk/client-s3");
  const { Client, Pool } = appRequire("pg");
  const processOne = LintConsumer.prototype.processOne;
  LintConsumer.prototype.processOne = function (...args) {
    return context.run({}, () => processOne.apply(this, args));
  };
  for (const method of ["claim", "inputs", "renew", "finishPrimary"]) {
    const original = LintJobAdapter.prototype[method];
    LintJobAdapter.prototype[method] = async function (...args) {
      const store = context.getStore();
      const start = performance.now(),
        used = cpu();
      if (method === "finishPrimary" && store) {
        store.finalizing = true;
        store.raw = args[1].raw;
        store.studio = args[1].studio;
      }
      try {
        const result = await original.apply(this, args);
        if (method === "claim" && result && store) {
          store.jobId = result.id;
          record("claim", {
            jobId: result.id,
            revision: String(result.specRevision),
            generation: String(result.generation),
            engineId: result.engineId,
          });
        }
        if (method === "inputs" && result && store) {
          store.snapshotHash = result.snapshot.contentHash;
          record("input-identity", {
            jobId: store.jobId,
            snapshotHash: store.snapshotHash,
            bundleHash: result.bundleHash,
          });
        }
        return result;
      } finally {
        if (store?.jobId)
          span(store, `queue.${method}`, start, used, { memory: memory() });
        if (method === "finishPrimary" && store) {
          store.finalizing = false;
          store.raw = undefined;
          store.studio = undefined;
        }
      }
    };
  }
  const run = Linter.prototype.run;
  Linter.prototype.run = async function (...args) {
    const store = context.getStore(),
      start = performance.now(),
      used = cpu();
    try {
      return await run.apply(this, args);
    } finally {
      span(store, "linter.run", start, used);
    }
  };
  const piscinaRun = Piscina.prototype.run;
  Piscina.prototype.run = async function (...args) {
    if (!args[0]?.snapshotHash) return piscinaRun.apply(this, args);
    const store = context.getStore(),
      start = performance.now(),
      used = cpu();
    record("piscina-dispatch", {
      jobId: store?.jobId,
      snapshotHash: args[0].snapshotHash,
    });
    try {
      const result = await piscinaRun.apply(this, args);
      span(store, "piscina.run", start, used, {
        workerThreadId: result.threadId,
        cacheHit: result.cacheHit,
        cacheSize: result.cacheSize,
        recycle: result.recycle,
        memory: memory(),
      });
      return result;
    } catch (error) {
      span(store, "piscina.run", start, used, { failed: true });
      throw error;
    }
  };
  const send = S3Client.prototype.send;
  S3Client.prototype.send = async function (...args) {
    const store = context.getStore(),
      start = performance.now(),
      used = cpu();
    const operation = args[0]?.constructor.name;
    const key = args[0]?.input?.Key ?? "";
    const role = key.includes("bundles")
      ? "bundle"
      : key.includes("snapshots")
        ? "snapshot"
        : "object";
    const result = await send.apply(this, args);
    span(store, `s3.${role}.${operation}.headers`, start, used, {
      attempts: result.$metadata?.attempts,
      retryDelayMs: result.$metadata?.totalRetryDelay,
    });
    if (result.Body?.once)
      result.Body.once("end", () => {
        span(store, `s3.${role}.${operation}.body`, start, used, {
          bytes: result.ContentLength,
        });
      });
    return result;
  };
  const query = Client.prototype.query;
  Client.prototype.query = function (...args) {
    const store = context.getStore(),
      start = performance.now(),
      used = cpu();
    const text = typeof args[0] === "string" ? args[0] : (args[0]?.text ?? "");
    const verb = /^\s*(\w+)/.exec(text)?.[1]?.toLowerCase() ?? "unknown";
    const table =
      verb === "update" ? /update\s+"?(\w+)/i.exec(text)?.[1] : null;
    const label = table ? `${verb}.${table}` : verb;
    const complete = () => {
      if (store?.jobId) span(store, `pg.${label}`, start, used);
    };
    if (typeof args.at(-1) === "function") {
      const callback = args.at(-1);
      args[args.length - 1] = function (...values) {
        complete();
        return callback.apply(this, values);
      };
      return query.apply(this, args);
    }
    const result = query.apply(this, args);
    if (result?.then)
      return result.then(
        (value) => {
          complete();
          return value;
        },
        (error) => {
          complete();
          throw error;
        },
      );
    return result;
  };
  const connect = Pool.prototype.connect;
  Pool.prototype.connect = function (...args) {
    const store = context.getStore(),
      start = performance.now(),
      used = cpu();
    const complete = () => {
      if (store?.jobId) span(store, "pg.acquire", start, used);
    };
    if (typeof args[0] === "function") {
      const callback = args[0];
      args[0] = function (...values) {
        complete();
        return callback.apply(this, values);
      };
      return connect.apply(this, args);
    }
    return connect.apply(this, args).then(
      (value) => {
        complete();
        return value;
      },
      (error) => {
        complete();
        throw error;
      },
    );
  };
  JSON.stringify = function (...args) {
    const store = context.getStore();
    const phase =
      store?.finalizing &&
      (args[0] === store.raw
        ? "serialize.raw"
        : args[0] === store.studio
          ? "serialize.studio"
          : null);
    if (!phase) return stringify.apply(JSON, args);
    const start = performance.now(),
      used = cpu();
    try {
      return stringify.apply(JSON, args);
    } finally {
      span(store, phase, start, used);
    }
  };
} else {
  const workers = appRequire("node:worker_threads");
  const nativeGc = new GCProfiler();
  const inspector = new Session();
  inspector.connect();
  inspector.post("Profiler.enable");
  inspector.post("Profiler.setSamplingInterval", { interval: 1000 });
  let referenceProfiles = 0;
  let task;
  const begin = (message) => {
    if (!message?.task?.snapshotHash) return;
    flushGc();
    task = {
      snapshotHash: message.task.snapshotHash,
      bytes: message.task.snapshot.byteLength,
      start: performance.now(),
      cpu: cpu(),
    };
    nativeGc.start();
    inspector.post("Profiler.start");
    record("worker-begin", {
      snapshotHash: task.snapshotHash,
      memory: memory(),
    });
  };
  // Piscina 5.3.2 receives most requests synchronously in its Atomics loop.
  const receive = workers.receiveMessageOnPort;
  workers.receiveMessageOnPort = function (...args) {
    const result = receive.apply(this, args);
    if (result) begin(result.message);
    return result;
  };
  const on = MessagePort.prototype.on;
  MessagePort.prototype.on = function (name, listener) {
    if (name !== "message") return on.call(this, name, listener);
    return on.call(this, name, function (message, ...args) {
      begin(message);
      return listener.call(this, message, ...args);
    });
  };
  const post = MessagePort.prototype.postMessage;
  MessagePort.prototype.postMessage = function (...args) {
    if (!task || !args[0]?.result?.studio) return post.apply(this, args);
    const nativeGcResult = nativeGc.stop();
    record("worker-gc", {
      snapshotHash: task.snapshotHash,
      statistics: nativeGcResult.statistics.map((entry) => ({
        type: entry.gcType,
        costUs: entry.cost,
        beforeHeap: entry.beforeGC.heapStatistics.usedHeapSize,
        afterHeap: entry.afterGC.heapStatistics.usedHeapSize,
      })),
    });
    const measuredTask = task;
    inspector.post("Profiler.stop", (error, response) => {
      if (error) {
        record("profile-error", { message: error.message });
        return;
      }
      if (
        performance.now() - measuredTask.start > 5000 ||
        (measuredTask.bytes > 100000 && referenceProfiles++ < 3)
      ) {
        for (const node of response.profile.nodes)
          if (node.callFrame.url.startsWith("data:"))
            node.callFrame.url = "data:[redacted]";
        const file = `${traceFile}.${threadId}.${measuredTask.snapshotHash}.cpuprofile`;
        writeFileSync(file, stringify(response.profile));
        record("cpu-profile", {
          snapshotHash: measuredTask.snapshotHash,
          file,
        });
      }
    });
    span(task, "worker.total.before-send", task.start, task.cpu, {
      memory: memory(),
      cacheHit: args[0].result.cacheHit,
      cacheSize: args[0].result.cacheSize,
    });
    const start = performance.now(),
      used = cpu();
    const result = post.apply(this, args);
    span(task, "worker.clone-send", start, used);
    task = undefined;
    return result;
  };
  syncBuiltinESMExports();
  let spectralRunning = false;
  const yaml = appRequire("yaml");
  const parse = yaml.parse;
  yaml.parse = function (...args) {
    if (!task) return parse.apply(this, args);
    const start = performance.now(),
      used = cpu();
    try {
      return parse.apply(this, args);
    } finally {
      span(
        task,
        spectralRunning ? "yaml.spectral-parse" : "yaml.pre-spectral-parse",
        start,
        used,
      );
    }
  };
  const { Spectral } = spectralRequire("@stoplight/spectral-core");
  const setRuleset = Spectral.prototype.setRuleset;
  Spectral.prototype.setRuleset = function (...args) {
    const start = performance.now(),
      used = cpu();
    try {
      return setRuleset.apply(this, args);
    } finally {
      if (task) span(task, "spectral.setRuleset", start, used);
    }
  };
  const run = Spectral.prototype.run;
  Spectral.prototype.run = async function (...args) {
    const start = performance.now(),
      used = cpu();
    spectralRunning = true;
    try {
      return await run.apply(this, args);
    } finally {
      spectralRunning = false;
      if (task) span(task, "spectral.run", start, used);
    }
  };
}
