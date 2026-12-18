import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Resolves the release version baked into the image / process.
 * Prefer APP_VERSION (CI / deployment), then /app/version.txt (Docker),
 * then repo-root version.txt (local monorepo), else "dev".
 */
export function resolveAppVersion(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): string {
  const fromEnv = env.APP_VERSION?.trim();
  if (fromEnv) {
    return fromEnv;
  }

  const candidates = [
    join(cwd, 'version.txt'),
    join(cwd, '..', 'version.txt'),
    join(cwd, '..', '..', 'version.txt'),
  ];

  for (const path of candidates) {
    try {
      const value = readFileSync(path, 'utf8').trim();
      if (value.length > 0) {
        return value;
      }
    } catch {
      // try next candidate
    }
  }

  return 'dev';
}
