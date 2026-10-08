import { execSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  APIORA_NEEDS_RULESET_PATH,
  ensureDefaultRulesetCache,
} from '@apiora/oas-spectral';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { config } from 'dotenv';
import { Wait } from 'testcontainers';

const gen = join(__dirname, '.env.e2e.generated');

export default async function globalSetup(): Promise<void> {
  rmSync(gen, { force: true });
  config({ path: join(__dirname, '.env.test'), quiet: true });

  const pg = await new PostgreSqlContainer('postgres:16-alpine')
    .withWaitStrategy(
      Wait.forLogMessage(/database system is ready to accept connections/),
    )
    .withDatabase('apiora_e2e')
    .withUsername('apiora')
    .withPassword('apiora')
    .start();
  const url = pg.getConnectionUri();

  const storageRoot = join(__dirname, 'storage-e2e');
  mkdirSync(storageRoot, { recursive: true });

  if (!process.env.APIORA_RULESET_PATH?.trim()) {
    const repoUrl = process.env.DEFAULT_RULESET_REPO_URL?.trim();
    if (!repoUrl) {
      throw new Error(
        'DEFAULT_RULESET_REPO_URL is required for e2e when APIORA_RULESET_PATH is unset',
      );
    }
    await ensureDefaultRulesetCache({
      cacheDir: join(storageRoot, 'rulesets-cache'),
      apioraNeedsRulesetPath: APIORA_NEEDS_RULESET_PATH,
      repoUrl,
      ref: process.env.DEFAULT_RULESET_REF ?? 'main',
      defaultEntryFile: 'main-businessapi-release-ruleset.yaml',
      requiredEntryFiles: [
        'main-businessapi-release-ruleset.yaml',
        'main-universal-ruleset.yaml',
        'main-ruleset.yaml',
      ],
    });
  }

  writeFileSync(
    gen,
    `DATABASE_URL=${JSON.stringify(url)}\nE2E_DATABASE_URL=${JSON.stringify(url)}\nE2E_POSTGRES_CONTAINER_ID=${JSON.stringify(pg.getId())}\nAPIORA_STORAGE_ROOT=${JSON.stringify(storageRoot)}\n`,
  );

  try {
    execSync('pnpm db:push --force', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: url, E2E_DATABASE_URL: url },
      stdio: 'pipe',
      maxBuffer: 20 << 20,
    });
  } catch (e) {
    await pg.stop();
    rmSync(gen, { force: true });
    throw e;
  }
}
