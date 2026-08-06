import { VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import type { INestApplication } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';
import type { App } from 'supertest/types';

import { AppModule } from '@app/app.module';
import { API_VERSION } from '@common/consts/api.const';
import { ClassValidatorValidationPipe } from '@common/pipes/class-validator-validation.pipe';
import { ZodValidationPipe } from '@common/pipes/zod-validation.pipe';

export const createE2EApp = async (): Promise<INestApplication<App>> => {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app: INestApplication<App> = moduleFixture.createNestApplication({
    logger: false,
  });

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
