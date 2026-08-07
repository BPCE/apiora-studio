import { VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { json, urlencoded } from 'express';

import type { INestApplication } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';
import type { App } from 'supertest/types';

import { AppModule } from '@app/app.module';
import { API_VERSION, HTTP_REQUEST_BODY_LIMIT } from '@common/consts/api.const';
import { ClassValidatorValidationPipe } from '@common/pipes/class-validator-validation.pipe';
import { ZodValidationPipe } from '@common/pipes/zod-validation.pipe';

export const createE2EApp = async (): Promise<INestApplication<App>> => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app: INestApplication<App> = moduleFixture.createNestApplication({
    logger: false,
    bodyParser: false,
  });
  app.use(json({ limit: HTTP_REQUEST_BODY_LIMIT }));
  app.use(urlencoded({ extended: true, limit: HTTP_REQUEST_BODY_LIMIT }));

  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_VERSION,
  });

  // Mirror the production global pipe stack so DTO validation runs in e2e.
  app.useGlobalPipes(
    new ClassValidatorValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
    new ZodValidationPipe(),
  );

  await app.init();
  return app;
};
