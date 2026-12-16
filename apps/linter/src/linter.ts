import { access } from "node:fs/promises";
import { Piscina } from "piscina";
import { S3Client } from "@aws-sdk/client-s3";
import { readImmutableObject } from "@apiora/lint-storage";
import { ENGINE_ID } from "./engine.js";
import type { LinterConfig } from "./config.js";
import type { LintRequest, LintResult, WorkerTask } from "./model.js";

export class LinterExecutionError extends Error {
  readonly quality = "failed" as const;
}

export class LinterBusyError extends LinterExecutionError {}

export class LinterClosedError extends LinterExecutionError {}

export class LinterTimeoutError extends LinterExecutionError {}

export class LinterFatalError extends LinterExecutionError {
  readonly name = "LinterFatalError";
}

export class Linter {
  private pool: Piscina<WorkerTask, LintResult>;

  private readonly active = new Set<Promise<LintResult>>();
  private readonly controllers = new Set<AbortController>();

  private closing = false;
  private recycleRequested = false;
  private recycling?: Promise<void>;
  private shutdown?: Promise<void>;
  private fatal?: LinterFatalError;

  private constructor(
    private readonly config: LinterConfig,
    private readonly s3: S3Client,
  ) {
    this.pool = this.makePool();
  }

  static async create(config: LinterConfig) {
    await access(new URL("./worker.js", import.meta.url));
    const linter = new Linter(config, new S3Client(config.s3));

    try {
      await linter.checkWorker();
      return linter;
    } catch (error) {
      await linter.close();
      throw error;
    }
  }

  get fatalError(): LinterFatalError | undefined {
    return this.fatal;
  }

  get availableSlots(): number {
    return this.closing || this.fatal || this.recycleRequested || this.recycling
      ? 0
      : Math.max(
          0,
          Math.min(
            this.config.threads - this.active.size,
            this.pool.idleThreads,
          ),
        );
  }

  run(request: LintRequest, signal?: AbortSignal): Promise<LintResult> {
    if (this.fatal) return Promise.reject(this.fatal);

    if (this.closing)
      return Promise.reject(new LinterClosedError("Linter is closing"));

    if (
      this.recycleRequested ||
      this.recycling ||
      this.active.size >= this.config.threads + this.config.maxQueue
    )
      return Promise.reject(new LinterBusyError("Linter capacity exhausted"));

    const controller = new AbortController();
    this.controllers.add(controller);
    const taskSignal = signal
      ? AbortSignal.any([controller.signal, signal])
      : controller.signal;
    const timeout = setTimeout(
      () => controller.abort(new LinterTimeoutError("Lint deadline exceeded")),
      this.config.taskTimeoutMs,
    );
    const work = this.execute(request, taskSignal)
      .catch((error: unknown) => {
        if (taskSignal.aborted) throw taskSignal.reason;

        controller.abort(error); // Cancel sibling S3 I/O when either immutable input fails.
        throw error instanceof LinterExecutionError
          ? error
          : new LinterExecutionError(
              error instanceof Error ? error.message : "Lint execution failed",
              { cause: error },
            );
      })
      .finally(async () => {
        clearTimeout(timeout);
        this.controllers.delete(controller);
        this.active.delete(work);

        if (this.recycleRequested && !this.active.size && !this.closing) {
          this.recycling = this.recyclePool().finally(() => {
            this.recycling = undefined;
          });
          await this.recycling;
        }
      });
    this.active.add(work);
    return work;
  }

  close(): Promise<void> {
    this.closing = true;
    return (this.shutdown ??= this.stop());
  }

  private async checkWorker() {
    const probe = (await this.pool.run({} as WorkerTask, {
      name: "probe",
      signal: AbortSignal.timeout(this.config.taskTimeoutMs),
    })) as unknown as { threadId: number; engineId: string };

    if (probe.threadId <= 0 || probe.engineId !== ENGINE_ID)
      throw new Error("Incompatible linter worker");
  }

  private async recyclePool() {
    try {
      await this.pool.close();

      if (!this.closing) {
        this.pool = this.makePool();
        await this.checkWorker();
      }

      this.recycleRequested = false;
    } catch (cause) {
      this.fatal = new LinterFatalError(
        "Pool recycling failed; restart linter",
        { cause },
      );
      this.recycleRequested = false;
      process.stderr.write(
        JSON.stringify({ event: "linter-fatal", engineId: ENGINE_ID }) + "\n",
      );

      // No retry framework: fail closed, stop the remaining threads, expose the fatal state.
      try {
        await this.pool.destroy();
      } catch {
        /* fatal cause is already retained */
      }

      throw this.fatal;
    }
  }

  private makePool() {
    const pool = new Piscina<WorkerTask, LintResult>({
      filename: new URL("./worker.js", import.meta.url).href,
      minThreads: this.config.threads,
      maxThreads: this.config.threads,
      concurrentTasksPerWorker: 1,
      maxQueue: this.config.maxQueue,
      resourceLimits: { maxOldGenerationSizeMb: this.config.workerHeapMb },
      closeTimeout: this.config.shutdownMs,
      workerData: {
        maxSnapshotBytes: this.config.maxSnapshotBytes,
        maxBundleBytes: this.config.maxBundleBytes,
        cacheEntries: this.config.cacheEntries,
        maxTasksPerWorker: this.config.maxTasksPerWorker,
        maxVersionsPerWorker: this.config.maxVersionsPerWorker,
      },
    });
    pool.on("error", () =>
      process.stderr.write(JSON.stringify({ event: "worker-error" }) + "\n"),
    );
    return pool;
  }

  private async execute(
    request: LintRequest,
    signal: AbortSignal,
  ): Promise<LintResult> {
    if (!/^[a-f0-9]{64}$/.test(request.bundleHash))
      throw new Error("Invalid bundle hash");

    const [snapshot, bundle] = await Promise.all([
      readImmutableObject(this.s3, this.config.bucket, request.snapshot, {
        maxBytes: this.config.maxSnapshotBytes,
        signal,
      }),
      readImmutableObject(this.s3, this.config.bucket, request.bundle, {
        maxBytes: this.config.maxBundleBytes,
        signal,
      }),
    ]);
    signal.throwIfAborted();
    const result = await this.pool.run(
      {
        snapshot: snapshot.bytes,
        snapshotHash: request.snapshot.contentHash,
        bundle: bundle.bytes,
        bundleContentHash: request.bundle.contentHash,
        bundleHash: request.bundleHash,
      },
      { signal },
    );

    if (
      result.threadId <= 0 ||
      result.engineId !== ENGINE_ID ||
      !["complete", "degraded"].includes(result.quality)
    )
      throw new Error("Invalid worker response");

    if (result.recycle) this.recycleRequested = true;

    return result;
  }

  private async stop() {
    const timer = setTimeout(() => {
      for (const controller of this.controllers)
        controller.abort(new LinterClosedError("Shutdown grace expired"));
    }, this.config.shutdownMs);

    try {
      await Promise.allSettled([...this.active]);
      await this.recycling;

      if (!this.fatal) await this.pool.close();
    } finally {
      clearTimeout(timer);

      try {
        await this.pool.destroy();
      } finally {
        this.s3.destroy();
      }
    }
  }
}
