import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { parse } from 'dotenv';

const gen = join(__dirname, '.env.e2e.generated');

export default function globalTeardown(): void {
  if (!existsSync(gen)) return;
  try {
    const id = parse(readFileSync(gen, 'utf8')).E2E_POSTGRES_CONTAINER_ID;
    if (id) execFileSync('docker', ['rm', '-f', id], { stdio: 'ignore' });
  } catch {
    /* noop: bad file, docker missing, or container already gone */
  }
  rmSync(gen, { force: true });
}
