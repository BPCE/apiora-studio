import { existsSync, readFileSync } from 'node:fs';

import { parse } from 'dotenv';

/**
 * Load backend env files. Secrets live in `.env.secrets` so Docker Compose can read
 * `.env` without interpreting bcrypt `$` sequences as variable substitution.
 *
 * In test, Jest already loaded `test/support/.env.test` (+ generated DATABASE_URL);
 * skip file loading so local `.env.secrets` cannot clobber those values.
 *
 * Otherwise: `.env` then `.env.secrets` (secrets win). Already-set `process.env`
 * keys are never overwritten (CI / shell-injected values).
 */
export function loadBackendEnv(): void {
  if (process.env.NODE_ENV === 'test') {
    return;
  }

  const fromFiles: Record<string, string> = {};

  for (const path of ['.env', '.env.secrets'] as const) {
    if (!existsSync(path)) {
      continue;
    }
    Object.assign(fromFiles, parse(readFileSync(path)));
  }

  for (const [key, value] of Object.entries(fromFiles)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}
