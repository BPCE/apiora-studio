import { parentPort, workerData } from 'node:worker_threads';

import {
  lintOpenApiContent,
  lintOpenApiFile,
  type LintOpenApiOptions,
} from './lint-openapi';
import type { OpenApiDiagnostic } from '@apiora/oas-diagnostics';

export type LintOpenApiWorkerJob =
  | { type: 'content'; content: string; options: LintOpenApiOptions }
  | { type: 'file'; filePath: string; options: LintOpenApiOptions };

export type LintOpenApiWorkerResult =
  | { ok: true; diagnostics: OpenApiDiagnostic[] }
  | { ok: false; message: string };

const job = workerData as LintOpenApiWorkerJob;

const run = (): Promise<OpenApiDiagnostic[]> => {
  if (job.type === 'file') {
    return lintOpenApiFile(job.filePath, job.options);
  }
  return lintOpenApiContent(job.content, job.options);
};

run()
  .then((diagnostics) => {
    const result: LintOpenApiWorkerResult = { ok: true, diagnostics };
    parentPort?.postMessage(result);
  })
  .catch((error: unknown) => {
    const result: LintOpenApiWorkerResult = {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
    parentPort?.postMessage(result);
  });
