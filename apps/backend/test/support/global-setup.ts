import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  APIORA_NEEDS_RULESET_PATH,
  ensureDefaultRulesetCache,
} from '@apiora/oas-spectral';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { config } from 'dotenv';
import { Wait } from 'testcontainers';

import { resolveLinterNodeBinary } from './resolve-linter-node-e2e';

const gen = join(__dirname, '.env.e2e.generated');
const linterCli = resolve(__dirname, '../../../linter/dist/main.js');

function resolveLinterEngineId(): string {
  if (!existsSync(linterCli)) {
    throw new Error(
      `Missing ${linterCli}; pretest:e2e must build @apiora/linter first`,
    );
  }

  const nodeBinary = resolveLinterNodeBinary();
  const engineId = execFileSync(nodeBinary, [linterCli, '--engine-id'], {
    encoding: 'utf8',
  }).trim();

  if (!engineId.startsWith('spectral-piscina-v1:')) {
    throw new Error(`Unexpected linter engine id: ${engineId}`);
  }

  return engineId;
}

export default async function globalSetup(): Promise<void> {
  rmSync(gen, { force: true });
  config({ path: join(__dirname, '.env.test'), quiet: true });

  const engineId = resolveLinterEngineId();
  process.env.APIORA_LINTER_ENGINE_ID = engineId;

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
    [
      `DATABASE_URL=${JSON.stringify(url)}`,
      `E2E_DATABASE_URL=${JSON.stringify(url)}`,
      `E2E_POSTGRES_CONTAINER_ID=${JSON.stringify(pg.getId())}`,
      `APIORA_STORAGE_ROOT=${JSON.stringify(storageRoot)}`,
      `APIORA_LINTER_ENGINE_ID=${JSON.stringify(engineId)}`,
      '',
    ].join('\n'),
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
