// Benchmark-only preload. It is not imported by the application or production image.
import { isMainThread } from "node:worker_threads";

function record(event, fields) {
  process.stderr.write(
    JSON.stringify({ event, time: new Date().toISOString(), ...fields }) + "\n",
  );
}

if (isMainThread) {
  process.on("worker", (worker) => {
    const threadId = worker.threadId;
    const lifecycle = (event, code) =>
      record(event, { threadId, code, rssBytes: process.memoryUsage().rss });

    lifecycle("benchmark-worker-created");
    worker.once("online", () => lifecycle("benchmark-worker-online"));
    worker.once("exit", (code) => lifecycle("benchmark-worker-exit", code));

    const timer = setInterval(async () => {
      try {
        const heap = await worker.getHeapStatistics();
        record("benchmark-worker-heap", {
          threadId,
          heapUsed: heap.used_heap_size,
          heapTotal: heap.total_heap_size,
        });
      } catch {
        // A terminating worker can no longer provide heap statistics.
      }
    }, 5000);
    timer.unref();
    worker.once("exit", () => clearInterval(timer));
  });

  if (process.env.BENCHMARK_OBSERVE_QUEUE === "true") {
    // Load persistence only in the main thread of the Docker benchmark, never in Piscina workers.
    const { LintJobAdapter } =
      await import("../../packages/lint-persistence/dist/index.js");
    for (const method of [
      "claim",
      "finishPrimary",
      "recoverExpired",
      "renew",
    ]) {
      const original = LintJobAdapter.prototype[method];
      LintJobAdapter.prototype[method] = async function (...args) {
        const result = await original.apply(this, args);
        if (
          (method === "claim" && result) ||
          method === "finishPrimary" ||
          (method === "recoverExpired" && result) ||
          (method === "renew" && !result)
        ) {
          record("benchmark-queue", {
            method,
            jobId:
              method === "claim"
                ? result.id
                : method === "finishPrimary"
                  ? args[0].id
                  : null,
            result: method === "claim" ? undefined : result,
          });
        }
        return result;
      };
    }
    const timer = setInterval(
      () =>
        record("benchmark-resource", {
          rss: process.memoryUsage().rss,
          cpu: process.cpuUsage(),
        }),
      1000,
    );
    timer.unref();
  }
}
