import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'dotenv';

const gen = join(__dirname, '.env.e2e.generated');

export default function globalTeardown(): void {
  if (!existsSync(gen)) return;
  const env = parse(readFileSync(gen, 'utf8'));
  for (const id of [env.E2E_S3_CONTAINER_ID, env.E2E_POSTGRES_CONTAINER_ID]) {
    if (!id) continue;
    try {
      execFileSync('docker', ['rm', '-f', id], { stdio: 'ignore' });
    } catch {
      // The isolated container may already have stopped.
    }
  }
  rmSync(gen, { force: true });
}
