import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parentPort, workerData } from "node:worker_threads";

import type { OpenApiDiagnostic } from "@apiora/oas-diagnostics";

import {
  lintOpenApiContentResult,
  type SpectralAnalysisResult,
  type LintOpenApiOptions,
} from "./lint-openapi";

/** Inline postMessage stays cheap below this; larger sets go through a temp file. */
export const WORKER_INLINE_DIAGNOSTICS_MAX = 2_000;

export type LintOpenApiWorkerJob =
  | { type: "content"; content: string; options: LintOpenApiOptions }
  | { type: "file"; filePath: string; options: LintOpenApiOptions };

export type LintOpenApiWorkerResult =
  | {
      ok: true;
      quality: SpectralAnalysisResult["quality"];
      diagnostics: OpenApiDiagnostic[];
    }
  | {
      ok: true;
      quality: SpectralAnalysisResult["quality"];
      diagnosticsPath: string;
    }
  | { ok: false; message: string };

const job = workerData as LintOpenApiWorkerJob;

const run = async (): Promise<SpectralAnalysisResult> =>
  lintOpenApiContentResult(
    job.type === "file" ? readFileSync(job.filePath, "utf8") : job.content,
    job.options,
  );

const postDiagnostics = ({
  diagnostics,
  quality,
}: SpectralAnalysisResult): void => {
  if (diagnostics.length <= WORKER_INLINE_DIAGNOSTICS_MAX) {
    const result: LintOpenApiWorkerResult = { ok: true, quality, diagnostics };
    parentPort?.postMessage(result);
    return;
  }

  const dir = mkdtempSync(join(tmpdir(), "apiora-spectral-"));
  const diagnosticsPath = join(dir, "diagnostics.json");
  writeFileSync(diagnosticsPath, JSON.stringify(diagnostics));
  const result: LintOpenApiWorkerResult = {
    ok: true,
    quality,
    diagnosticsPath,
  };
  parentPort?.postMessage(result);
};

run()
  .then((diagnostics) => {
    postDiagnostics(diagnostics);
  })
  .catch((error: unknown) => {
    const result: LintOpenApiWorkerResult = {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
    parentPort?.postMessage(result);
  });
