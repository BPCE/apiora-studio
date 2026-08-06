import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { config as loadEnv } from 'dotenv';
import { stringify } from 'yaml';

import { AppModule } from '@app/app.module';
import { API_VERSION } from '@common/consts/api.const';

import { loadBackendEnv } from '../../load-env';
import { buildOpenApiDocument } from './swagger';

const OUTPUT_DIR = join(process.cwd(), 'openapi');
const OUTPUT_JSON = join(OUTPUT_DIR, 'openapi.json');
const OUTPUT_YAML = join(OUTPUT_DIR, 'openapi.yaml');

function loadOptionalEnvFiles(): void {
  loadBackendEnv();
  loadEnv({
    path: resolve(process.cwd(), 'test/support/.env.test'),
    override: false,
    quiet: true,
  });
}

async function bootstrap(): Promise<void> {
  loadOptionalEnvFiles();

  const app = await NestFactory.create(AppModule, { logger: false });

  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_VERSION,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const document = buildOpenApiDocument(app);
  await mkdir(dirname(OUTPUT_JSON), { recursive: true });
  await writeFile(
    OUTPUT_JSON,
    `${JSON.stringify(document, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    OUTPUT_YAML,
    `${stringify(document, { lineWidth: 120 })}\n`,
    'utf8',
  );
  await app.close();

  process.stdout.write(`Wrote ${OUTPUT_JSON}\nWrote ${OUTPUT_YAML}\n`);
}

void bootstrap();
