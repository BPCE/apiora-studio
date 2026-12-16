import { execFileSync, execSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { config } from 'dotenv';
import { GenericContainer, Wait } from 'testcontainers';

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

  const accessKey = 'apiora-e2e';
  const secretKey = 'apiora-e2e-local-only';
  const bucket = 'apiora-e2e';
  const storage = await new GenericContainer('chrislusf/seaweedfs:4.52')
    .withCommand(['mini', '-dir=/data'])
    .withEnvironment({
      AWS_ACCESS_KEY_ID: accessKey,
      AWS_SECRET_ACCESS_KEY: secretKey,
      S3_BUCKET: bucket,
    })
    .withExposedPorts(8333)
    .withWaitStrategy(Wait.forHttp('/healthz', 8333))
    .start()
    .catch(async (error: unknown) => {
      await pg.stop();
      throw error;
    });
  const endpoint = `http://${storage.getHost()}:${storage.getMappedPort(8333)}`;

  writeFileSync(
    gen,
    [
      `DATABASE_URL=${JSON.stringify(url)}`,
      `E2E_DATABASE_URL=${JSON.stringify(url)}`,
      `E2E_POSTGRES_CONTAINER_ID=${JSON.stringify(pg.getId())}`,
      `E2E_S3_CONTAINER_ID=${JSON.stringify(storage.getId())}`,
      `APIORA_S3_ENDPOINT=${JSON.stringify(endpoint)}`,
      `APIORA_S3_BUCKET=${bucket}`,
      `APIORA_S3_ACCESS_KEY_ID=${accessKey}`,
      `APIORA_S3_SECRET_ACCESS_KEY=${secretKey}`,
      'APIORA_S3_REGION=us-east-1',
      'APIORA_S3_FORCE_PATH_STYLE=true',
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
    await Promise.allSettled([pg.stop(), storage.stop()]);
    rmSync(gen, { force: true });
    throw e;
  }
}
