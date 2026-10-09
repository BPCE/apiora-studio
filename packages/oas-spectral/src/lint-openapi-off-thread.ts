import { Worker } from 'node:worker_threads';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { OpenApiDiagnostic } from '@apiora/oas-diagnostics';

import {
  lintOpenApiContent,
  lintOpenApiFile,
  type LintOpenApiOptions,
} from './lint-openapi';
import type {
  LintOpenApiWorkerJob,
  LintOpenApiWorkerResult,
} from './lint-openapi-worker';

const resolveWorkerPath = (): string => {
  const selfPath = fileURLToPath(import.meta.url);
  const ext = selfPath.endsWith('.cjs') ? '.cjs' : '.js';
  return join(dirname(selfPath), `lint-openapi-worker${ext}`);
};

const runWorkerJob = (
  job: LintOpenApiWorkerJob,
): Promise<OpenApiDiagnostic[]> =>
  new Promise((resolve, reject) => {
    let settled = false;
    const worker = new Worker(resolveWorkerPath(), { workerData: job });

    const finish = (error?: Error, diagnostics?: OpenApiDiagnostic[]) => {
      if (settled) {
        return;
      }
      settled = true;
      void worker.terminate();
      if (error) {
        reject(error);
        return;
      }
      resolve(diagnostics ?? []);
    };

    worker.once('message', (message: LintOpenApiWorkerResult) => {
      if (message.ok) {
        finish(undefined, message.diagnostics);
        return;
      }
      finish(new Error(message.message));
    });
    worker.once('error', (error) => {
      finish(error);
    });
    worker.once('exit', (code) => {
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
    return await runWorkerJob({ type: 'content', content, options });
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
    return await runWorkerJob({ type: 'file', filePath, options });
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
    error.message.includes('Cannot find module') ||
    (error as NodeJS.ErrnoException).code === 'ERR_MODULE_NOT_FOUND'
  );
};
