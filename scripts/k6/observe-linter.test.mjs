import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "node:test";

const exec = promisify(execFile);

test("writes independently parseable lifecycle and heap JSON lines for a real worker", async () => {
  const { stderr } = await exec(
    process.execPath,
    [
      "--import",
      new URL("./observe-linter.mjs", import.meta.url).href,
      "--input-type=module",
      "-e",
      `import { Worker } from 'node:worker_threads';
     const worker = new Worker('setTimeout(() => {}, 5500)', { eval: true });
     await new Promise((resolve, reject) => {
       worker.once('error', reject);
       worker.once('exit', resolve);
     });`,
    ],
    {
      env: {
        ...process.env,
        NODE_OPTIONS: "",
        BENCHMARK_OBSERVE_QUEUE: "false",
      },
      timeout: 15000,
    },
  );

  const events = stderr
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.ok(events.some((event) => event.event === "benchmark-worker-created"));
  assert.ok(events.some((event) => event.event === "benchmark-worker-online"));
  assert.ok(events.some((event) => event.event === "benchmark-worker-exit"));
  const heap = events.find((event) => event.event === "benchmark-worker-heap");
  assert.ok(heap);
  assert.ok(heap.threadId > 0);
  assert.ok(heap.heapUsed > 0);
  assert.ok(heap.heapTotal >= heap.heapUsed);
  assert.equal(new Set(events.map((event) => event.threadId)).size, 1);
});

test("preserves queue method arguments, receiver, result and rejection", async () => {
  const persistence = new URL(
    "../../packages/lint-persistence/dist/index.js",
    import.meta.url,
  ).href;
  const observer = new URL("./observe-linter.mjs", import.meta.url).href;
  // Install controlled methods before loading the preload; no database or lint task runs.
  const { stdout, stderr } = await exec(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import assert from 'node:assert/strict';
       import { randomUUID } from 'node:crypto';
       const { LintJobAdapter } = await import(${JSON.stringify(persistence)});
       const adapter = Object.create(LintJobAdapter.prototype);
       const args = [randomUUID(), 'benchmark-engine', 1000];
       const job = { id: randomUUID() };
       const failure = new Error('Expected queue failure');
       let calls = 0;
       LintJobAdapter.prototype.claim = async function (...received) {
         assert.equal(this, adapter);
         assert.deepEqual(received, args);
         if (++calls === 2) throw failure;
         return job;
       };
       await import(${JSON.stringify(observer)});
       assert.equal(await adapter.claim(...args), job);
       await assert.rejects(adapter.claim(...args), (error) => error === failure);
       assert.equal(calls, 2);
       console.log(job.id);`,
    ],
    {
      env: {
        ...process.env,
        NODE_OPTIONS: "",
        BENCHMARK_OBSERVE_QUEUE: "true",
      },
      timeout: 15000,
    },
  );

  const events = stderr
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(events.length, 1);
  assert.equal(events[0].event, "benchmark-queue");
  assert.equal(events[0].method, "claim");
  assert.equal(events[0].jobId, stdout.trim());
});
