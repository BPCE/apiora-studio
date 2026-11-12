import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import {
  LINT_PROTOCOL_VERSION,
  STUDIO_POLICY_ID,
} from "@apiora/lint-persistence";
import type { PrimaryJobPort, ClaimedLintJob } from "@apiora/lint-persistence";
import {
  SnapshotIntegrityError,
  SnapshotNotFoundError,
} from "@apiora/lint-storage";
import { ENGINE_ID } from "./engine.js";
import {
  Linter,
  LinterExecutionError,
  LinterTimeoutError,
  LinterBusyError,
  LinterClosedError,
} from "./linter.js";
import type { ConsumerConfig } from "./config.js";

export class LeaseLostError extends LinterExecutionError {}

const shadowCompatibility = {
  publicationMode: "shadow",
  protocolVersion: LINT_PROTOCOL_VERSION,
  policyId: STUDIO_POLICY_ID,
} as const;

export function isWorkerOutOfMemory(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  const value = error as { code?: string; cause?: unknown };
  return (
    value.code === "ERR_WORKER_OUT_OF_MEMORY" ||
    (value.cause !== undefined &&
      value.cause !== error &&
      isWorkerOutOfMemory(value.cause))
  );
}

export function isTransient(error: unknown): boolean {
  if (isWorkerOutOfMemory(error)) return false;

  if (
    error instanceof LinterTimeoutError ||
    error instanceof LinterBusyError ||
    error instanceof LinterClosedError
  )
    return true;

  if (
    error instanceof SnapshotIntegrityError ||
    error instanceof SnapshotNotFoundError
  )
    return false;

  if (!error || typeof error !== "object") return false;

  const value = error as {
    cause?: unknown;
    code?: string;
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const status = value.$metadata?.httpStatusCode;

  // Piscina 5.3.2 exposes these infrastructure failures as plain Errors.
  if (
    error instanceof Error &&
    (/^worker exited with code: \d+$/.test(error.message) ||
      [
        "Terminating worker thread",
        "Task queue is at limit",
        "No task queue available and all Workers are busy",
      ].includes(error.message))
  )
    return true;

  // node-postgres exposes SQLSTATE as code; Drizzle may wrap it in cause.
  if (
    typeof value.code === "string" &&
    (/^08[0-9A-Z]{3}$/.test(value.code) ||
      [
        "40001", // serialization failure
        "40P01", // deadlock
        "55P03", // lock timeout / lock not available
        "57014", // statement timeout / query cancelled
        "57P01", // administrator shutdown
        "57P02", // crash shutdown
        "57P03", // cannot connect now
        "53300", // too many connections
      ].includes(value.code))
  )
    return true;

  if (status === 429 || (status !== undefined && status >= 500)) return true;

  if (
    [
      "ECONNRESET",
      "ECONNREFUSED",
      "ETIMEDOUT",
      "ENOTFOUND",
      "EAI_AGAIN",
    ].includes(value.code ?? "") ||
    ["TimeoutError", "RequestTimeout", "NetworkingError"].includes(
      value.name ?? "",
    )
  )
    return true;

  return value.cause !== undefined && value.cause !== error
    ? isTransient(value.cause)
    : false;
}

// Never log Drizzle query text/parameters or document contents.
export function lintFailureDetails(error: unknown) {
  const outer = error instanceof Error ? error : undefined;
  let cause = outer;
  for (let depth = 0; depth < 4 && cause?.cause instanceof Error; depth++) {
    if (cause.cause === cause) break;
    cause = cause.cause;
  }
  const code = cause && "code" in cause ? cause.code : undefined;
  return {
    errorName: outer?.name ?? "UnknownError",
    causeName: cause?.name,
    errorCode: typeof code === "string" ? code : undefined,
    errorMessage:
      cause && ("query" in cause || "params" in cause)
        ? "Database operation failed"
        : cause?.message.split("\n")[0]?.slice(0, 200),
  };
}

export class LintConsumer {
  private readonly owner = `${hostname()}:${process.pid}:${randomUUID()}`;

  private readonly stopping = new AbortController();
  private readonly active = new Set<Promise<boolean>>();

  private shutdown?: Promise<void>;
  private preparing = 0;

  constructor(
    private readonly queue: PrimaryJobPort,
    private readonly linter: Linter,
    private readonly config: ConsumerConfig,
    private readonly threads: number,
    private readonly mode: "primary" | "shadow" = "shadow",
  ) {
    if (config.engineId !== ENGINE_ID)
      throw new Error("Configured engine does not match this build");
  }

  private get compatibility() {
    return { ...shadowCompatibility, publicationMode: this.mode };
  }

  processOnce(): Promise<boolean> {
    if (
      this.stopping.signal.aborted ||
      this.active.size >= this.threads ||
      this.linter.availableSlots <= this.preparing
    )
      return Promise.resolve(false);

    let preparing = true;
    this.preparing++;
    const release = () => {
      if (preparing) {
        this.preparing--;
        preparing = false;
      }
    };
    const work = this.processOne(release).finally(() => {
      release();
      this.active.delete(work);
    });
    this.active.add(work);
    return work;
  }

  async run(): Promise<void> {
    const loop = async () => {
      while (!this.stopping.signal.aborted) {
        try {
          if (await this.processOnce()) continue;
        } catch (error) {
          if (this.linter.fatalError) throw error;

          process.stderr.write(
            JSON.stringify({
              event: "lint-database-unavailable",
              ...lintFailureDetails(error),
            }) + "\n",
          );
        }

        try {
          await sleep(this.config.pollMs, undefined, {
            signal: this.stopping.signal,
          });
        } catch {
          /* stop interrupts polling */
        }
      }
    };
    await Promise.all(Array.from({ length: this.threads }, loop));
  }

  close(): Promise<void> {
    this.stopping.abort();
    return (this.shutdown ??= (async () => {
      try {
        await this.linter.close();
      } finally {
        await Promise.allSettled([...this.active]);
      }
    })());
  }

  private async processOne(release: () => void): Promise<boolean> {
    await this.queue.recoverExpired(100, {
      ...this.compatibility,
      engineId: ENGINE_ID,
      backoffMs: this.config.backoffMs,
    });

    if (this.stopping.signal.aborted) return false;

    const job = await this.queue.claim(
      this.owner,
      ENGINE_ID,
      this.config.leaseMs,
      this.compatibility,
    );

    if (!job) return false;

    const controller = new AbortController();
    let renewal: Promise<void> | undefined;
    const lose = (cause?: unknown) =>
      controller.abort(new LeaseLostError("Job lease lost", { cause }));
    const timer = setInterval(
      () => {
        if (renewal || controller.signal.aborted) return;

        renewal = this.queue
          .renew(job.id, job.leaseToken, this.config.leaseMs)
          .then((ok) => {
            if (!ok) lose();
          })
          .catch((error: unknown) => {
            if (isTransient(error)) {
              this.log(
                "lint-heartbeat-deferred",
                job,
                "transient",
                "heartbeat",
                error,
              );
            } else {
              lose(error);
            }
          })
          .finally(() => {
            renewal = undefined;
          });
      },
      Math.max(1, Math.floor(this.config.leaseMs / 3)),
    );

    let stage = "load-inputs";
    try {
      if (this.stopping.signal.aborted)
        throw new LinterClosedError("Consumer stopping");

      const input = await this.queue.inputs(job);

      if (!input) throw new LeaseLostError("Job no longer current");

      release();
      stage = "analysis";
      const result = await this.linter.run(input, controller.signal);
      controller.signal.throwIfAborted();
      stage = "record-result";
      const beforeFinalize = async () => {
        clearInterval(timer);
        await renewal;
        controller.signal.throwIfAborted();
        if (
          !(await this.queue.renew(job.id, job.leaseToken, this.config.leaseMs))
        )
          throw new LeaseLostError("Finalization lease is no longer valid");
      };
      const settled = await (this.mode === "primary"
        ? this.queue.finishPrimary(job, result, beforeFinalize)
        : this.queue.finishShadow(job, result, beforeFinalize));
      if (!settled)
        throw new LeaseLostError("Finalization rejected by PostgreSQL fencing");
    } catch (error) {
      if (error instanceof LeaseLostError || controller.signal.aborted) {
        this.log(
          "lint-attempt-fenced",
          job,
          "lease-lost",
          stage,
          controller.signal.reason ?? error,
        );
      } else {
        const oom = isWorkerOutOfMemory(error);
        const retry = !oom && (isTransient(error) || !!this.linter.fatalError);
        const inputError =
          error instanceof LinterExecutionError ? error.cause : error;
        const invalidInput =
          inputError instanceof SnapshotIntegrityError ||
          inputError instanceof SnapshotNotFoundError;
        const code = oom
          ? "worker-out-of-memory"
          : this.stopping.signal.aborted
            ? "shutdown"
            : this.linter.fatalError
              ? "pool-fatal"
              : retry
                ? "transient"
                : invalidInput
                  ? "invalid-input"
                  : "execution-failed";
        const base = Math.min(
          this.config.maxBackoffMs,
          this.config.backoffMs * 2 ** Math.min(job.attemptCount - 1, 20),
        );
        const delay =
          code === "shutdown"
            ? 0
            : Math.floor(base * (0.5 + Math.random() * 0.5));
        this.log("lint-attempt-failed", job, code, stage, error);
        await (this.mode === "primary"
          ? this.queue.failPrimary(job, code, retry ? delay : null)
          : this.queue.failShadow(job, code, retry ? delay : null));
      }

      if (this.linter.fatalError) {
        this.stopping.abort();
        throw this.linter.fatalError;
      }
    } finally {
      clearInterval(timer);
      await renewal;
    }

    return true;
  }

  private log(
    event: string,
    job: ClaimedLintJob,
    code: string,
    stage: string,
    error: unknown,
  ) {
    process.stderr.write(
      JSON.stringify({
        event,
        publicationMode: this.mode,
        jobId: job.id,
        projectId: job.projectId,
        revision: job.specRevision?.toString() ?? null,
        engineId: job.engineId,
        attempt: job.attemptCount,
        code,
        stage,
        ...lintFailureDetails(error),
        ...(code === "worker-out-of-memory"
          ? {
              errorCode: "ERR_WORKER_OUT_OF_MEMORY",
              message:
                "Worker exceeded its configured V8 heap limit; not retried",
            }
          : {}),
      }) + "\n",
    );
  }
}

// Retained for observation tests; publication mode remains explicit.
export { LintConsumer as ShadowConsumer };
