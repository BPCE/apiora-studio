import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

import type { OpenApiDiagnostic } from '@apiora/oas-diagnostics';

import {
  lintOpenApiContent,
  lintOpenApiFile,
  type LintOpenApiOptions,
} from './lint-openapi';

/** Inline postMessage stays cheap below this; larger sets go through a temp file. */
export const WORKER_INLINE_DIAGNOSTICS_MAX = 2_000;

export type LintOpenApiWorkerJob =
  | { type: 'content'; content: string; options: LintOpenApiOptions }
  | { type: 'file'; filePath: string; options: LintOpenApiOptions };

export type LintOpenApiWorkerResult =
  | { ok: true; diagnostics: OpenApiDiagnostic[] }
  | { ok: true; diagnosticsPath: string }
  | { ok: false; message: string };

const job = workerData as LintOpenApiWorkerJob;

const run = (): Promise<OpenApiDiagnostic[]> => {
  if (job.type === 'file') {
    return lintOpenApiFile(job.filePath, job.options);
  }
  return lintOpenApiContent(job.content, job.options);
};

const postDiagnostics = (diagnostics: OpenApiDiagnostic[]): void => {
  if (diagnostics.length <= WORKER_INLINE_DIAGNOSTICS_MAX) {
    const result: LintOpenApiWorkerResult = { ok: true, diagnostics };
    parentPort?.postMessage(result);
    return;
  }

  const dir = mkdtempSync(join(tmpdir(), 'apiora-spectral-'));
  const diagnosticsPath = join(dir, 'diagnostics.json');
  writeFileSync(diagnosticsPath, JSON.stringify(diagnostics));
  const result: LintOpenApiWorkerResult = { ok: true, diagnosticsPath };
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
