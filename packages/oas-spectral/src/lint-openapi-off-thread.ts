import { readFile, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

import type { OpenApiDiagnostic } from "@apiora/oas-diagnostics";

import {
  lintOpenApiContent,
  lintOpenApiFile,
  type LintOpenApiOptions,
  type SpectralAnalysisResult,
} from "./lint-openapi";
import type {
  LintOpenApiWorkerJob,
  LintOpenApiWorkerResult,
} from "./lint-openapi-worker";

const resolveWorkerPath = (): string => {
  const selfPath = fileURLToPath(import.meta.url);
  const ext = selfPath.endsWith(".cjs") ? ".cjs" : ".js";
  return join(dirname(selfPath), `lint-openapi-worker${ext}`);
};

const readDiagnosticsPayload = async (
  message: Extract<LintOpenApiWorkerResult, { ok: true }>,
): Promise<OpenApiDiagnostic[]> => {
  if ("diagnostics" in message) {
    return message.diagnostics;
  }

  const diagnosticsPath = message.diagnosticsPath;

  try {
    const raw = await readFile(diagnosticsPath, "utf8");
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      throw new Error("Spectral worker diagnostics file is not an array");
    }

    return parsed as OpenApiDiagnostic[];
  } finally {
    await rm(dirname(diagnosticsPath), { recursive: true, force: true });
  }
};

/** Kill hung Spectral workers (large rulesets / pathological specs). */
const SPECTRAL_WORKER_TIMEOUT_MS = 120_000;

const runWorkerJob = (
  job: LintOpenApiWorkerJob,
): Promise<SpectralAnalysisResult> =>
  new Promise((resolve, reject) => {
    let settled = false;
    const worker = new Worker(resolveWorkerPath(), { workerData: job });

    const finish = (error?: Error, result?: SpectralAnalysisResult) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      void worker.terminate();

      if (error) {
        reject(error);
        return;
      }

      if (!result) return reject(new Error("Missing Spectral worker result"));

      resolve(result);
    };

    const timeout = setTimeout(() => {
      finish(
        new Error(
          `Spectral worker timed out after ${SPECTRAL_WORKER_TIMEOUT_MS}ms`,
        ),
      );
    }, SPECTRAL_WORKER_TIMEOUT_MS);

    worker.once("message", (message: LintOpenApiWorkerResult) => {
      if (!message.ok) {
        finish(new Error(message.message));
        return;
      }

      void readDiagnosticsPayload(message).then(
        (diagnostics) =>
          finish(undefined, { quality: message.quality, diagnostics }),
        (error: unknown) =>
          finish(error instanceof Error ? error : new Error(String(error))),
      );
    });
    worker.once("error", (error) => {
      finish(error);
    });
    worker.once("exit", (code) => {
      if (!settled && code !== 0) {
        finish(new Error(`Spectral worker exited with code ${code}`));
      }
    });
  });
/**
 * Runs Spectral off the Nest/main event loop so large contracts do not freeze the API.
 * Falls back in-process when the worker bundle is missing (e.g. source-only test runs).
 */
export const lintOpenApiContentOffThread = async (
  content: string,
  options: LintOpenApiOptions = {},
): Promise<OpenApiDiagnostic[]> => {
  try {
    return (await lintOpenApiContentResultOffThread(content, options))
      .diagnostics;
  } catch (error) {
    if (isWorkerUnavailable(error)) {
      return lintOpenApiContent(content, options);
    }

    throw error;
  }
};

export const lintOpenApiFileOffThread = async (
  filePath: string,
  options: LintOpenApiOptions = {},
): Promise<OpenApiDiagnostic[]> => {
  try {
    return (await runWorkerJob({ type: "file", filePath, options }))
      .diagnostics;
  } catch (error) {
    if (isWorkerUnavailable(error)) {
      return lintOpenApiFile(filePath, options);
    }

    throw error;
  }
};

const isWorkerUnavailable = (error: unknown): boolean => {
  if (!(error instanceof Error)) {
    return false;
  }

  return (
    error.message.includes("Cannot find module") ||
    (error as NodeJS.ErrnoException).code === "ERR_MODULE_NOT_FOUND"
  );
};

/** Structured analysis for immutable observations. A missing worker is a technical failure. */
export const lintOpenApiContentResultOffThread = (
  content: string,
  options: LintOpenApiOptions = {},
): Promise<SpectralAnalysisResult> =>
  runWorkerJob({ type: "content", content, options });
