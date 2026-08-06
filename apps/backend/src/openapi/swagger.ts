import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';

import type { INestApplication } from '@nestjs/common';

import { API_VERSION_URI_PREFIX } from '@common/consts/api.const';
import { ConfigurationService } from '@infrastructure/config/configuration.service';

import { stripUriVersionPrefixFromOpenApiPaths } from './open-api-path-version.transform';

import type { AppConfig } from '@infrastructure/config/validate-env';

/**
 * Public origin for OpenAPI `servers` (no trailing slash). Version segment is appended in code.
 * Override in CI or local overrides when the published spec must advertise another host.
 */
function resolveOpenApiPublicOrigin(
  configurationService: ConfigurationService,
): string {
  const fromEnv = process.env.OPENAPI_SERVER_URL?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/$/, '');
  }
  return `http://localhost:${configurationService.port}`;
}

function resolveOpenApiServerEnvironmentDescription(
  nodeEnv: AppConfig['NODE_ENV'],
): string {
  switch (nodeEnv) {
    case 'production':
      return 'Production';
    case 'test':
      return 'Test';
    case 'development':
      return 'Local development';
  }
}

export const buildOpenApiDocument = (app: INestApplication) => {
  const configurationService = app.get(ConfigurationService);
  const publicOrigin = resolveOpenApiPublicOrigin(configurationService);
  const versionedBaseUrl = `${publicOrigin}/${API_VERSION_URI_PREFIX}`;

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Apiora API')
    .setDescription(
      'HTTP APIs exposed by the Apiora backend. This specification describes request and response shapes for client integrations.',
    )
    .setVersion('1.0')
    .addServer(
      versionedBaseUrl,
      resolveOpenApiServerEnvironmentDescription(configurationService.nodeEnv),
    )
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig, {
    operationIdFactory: (controllerKey, methodKey) =>
      `${controllerKey}_${methodKey}`,
  });

  stripUriVersionPrefixFromOpenApiPaths(document, API_VERSION_URI_PREFIX);

  return cleanupOpenApiDoc(document);
};
