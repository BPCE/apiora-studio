import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import type { ChildProcess } from 'node:child_process';

import { resolveLinterNodeBinary } from './resolve-linter-node-e2e';

const LINTER_CLI = resolve(__dirname, '../../../linter/dist/main.js');

export type LinterConsumerHandle = {
  stop: () => Promise<void>;
};

/** Spawns the primary linter consumer against the current e2e env (Postgres + S3). */
export function startLinterConsumer(): LinterConsumerHandle {
  if (!existsSync(LINTER_CLI)) {
    throw new Error(
      `Missing ${LINTER_CLI}; build @apiora/linter before test:e2e`,
    );
  }

  const engineId = process.env.APIORA_LINTER_ENGINE_ID;

  if (!engineId) {
    throw new Error(
      'APIORA_LINTER_ENGINE_ID is required to start the e2e linter',
    );
  }

  const nodeBinary = resolveLinterNodeBinary();
  const stderrChunks: Buffer[] = [];
  const child: ChildProcess = spawn(nodeBinary, [LINTER_CLI, '--consume'], {
    env: {
      ...process.env,
      APIORA_LINTER_ENGINE_ID: engineId,
      APIORA_LINTER_POLL_MS: process.env.APIORA_LINTER_POLL_MS ?? '50',
      APIORA_LINTER_THREADS: process.env.APIORA_LINTER_THREADS ?? '1',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });

  const exited = new Promise<void>((done, reject) => {
    child.once('exit', (code) => {
      if (code && code !== 0) {
        reject(
          new Error(
            `Linter consumer exited with code ${code}: ${Buffer.concat(stderrChunks).toString('utf8')}`,
          ),
        );
        return;
      }

      done();
    });
    child.once('error', reject);
  });

  return {
    async stop() {
      if (child.killed || child.exitCode !== null) {
        await exited.catch(() => undefined);
        return;
      }

      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000);

      try {
        await exited.catch(() => undefined);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
