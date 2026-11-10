import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';

import {
  API_VERSION,
  API_VERSION_URI_PREFIX,
  HTTP_REQUEST_BODY_LIMIT,
} from '@common/consts/api.const';
import { ClassValidatorValidationPipe } from '@common/pipes/class-validator-validation.pipe';
import { ZodValidationPipe } from '@common/pipes/zod-validation.pipe';

import { ConfigurationService } from './infrastructure/config/configuration.service';
import { buildOpenApiDocument } from './openapi/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  // Disable Nest's default 100kb body parser so large OpenAPI YAML imports can be saved.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.enableShutdownHooks();

  app.use(json({ limit: HTTP_REQUEST_BODY_LIMIT }));
  app.use(urlencoded({ extended: true, limit: HTTP_REQUEST_BODY_LIMIT }));

  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_VERSION,
  });

  app.useGlobalPipes(
    new ClassValidatorValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
    new ZodValidationPipe(),
  );

  const swaggerDocument = buildOpenApiDocument(app);
  SwaggerModule.setup(`${API_VERSION_URI_PREFIX}/docs`, app, swaggerDocument);

  const configurationService = app.get(ConfigurationService);
  app.enableCors({
    origin: configurationService.corsOrigins,
    credentials: true,
    exposedHeaders: ['ETag'],
  });

  await app.listen(configurationService.port);
}

void bootstrap();
