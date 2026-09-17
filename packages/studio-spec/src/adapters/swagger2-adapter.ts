import { SWAGGER_2_IDENTITY, type SpecIdentity } from '@apiora/oas-parser';

import type { CanonicalizeResult } from './oas3-adapter';
import { rewriteRefsToCanonical, rewriteRefsToSwagger2 } from '../spec-refs';
import { cloneSpecValue, isSpecRecord, readSpecString, readSpecStringArray } from '../spec-record';
import { convertNullableToOas3, convertNullableToSwagger2 } from './swagger2-nullable';
import {
  convertPathItemToOas3,
  convertPathItemToSwagger2,
  convertRootResponsesToOas3,
  convertRootResponsesToSwagger2,
} from './swagger2-operations';
import { convertRootParametersToOas3, convertRootParametersToSwagger2 } from './swagger2-params';
import {
  convertSecurityDefinitionsToOas3,
  convertSecuritySchemesToSwagger2,
} from './swagger2-security';
import { serversFromSwagger2, serversToSwagger2 } from './swagger2-servers';

export { serversFromSwagger2, swagger2ToServersForm } from './swagger2-servers';

const SWAGGER2_MANAGED_ROOT_KEYS = new Set([
  'swagger',
  'openapi',
  'info',
  'host',
  'basePath',
  'schemes',
  'paths',
  'definitions',
  'parameters',
  'responses',
  'securityDefinitions',
  'security',
  'tags',
]);

function collectPassthrough(doc: Record<string, unknown>): Record<string, unknown> {
  const passthrough: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc)) {
    if (SWAGGER2_MANAGED_ROOT_KEYS.has(key)) {
      continue;
    }
    if (key.startsWith('x-apiora-')) {
      continue;
    }
    passthrough[key] = cloneSpecValue(value);
  }
  return passthrough;
}

export function swagger2ToCanonical(doc: Record<string, unknown>): CanonicalizeResult {
  const identity: SpecIdentity = {
    family: 'swagger',
    version:
      readSpecString(doc['swagger']) === '2'
        ? '2.0'
        : readSpecString(doc['swagger']) || SWAGGER_2_IDENTITY.version,
  };
  if (typeof doc['swagger'] === 'number' && doc['swagger'] === 2) {
    identity.version = '2.0';
  }

  const globals = {
    consumes: readSpecStringArray(doc['consumes']),
    produces: readSpecStringArray(doc['produces']),
  };

  const pathsRaw = isSpecRecord(doc['paths']) ? doc['paths'] : {};
  const paths: Record<string, unknown> = {};
  for (const [path, item] of Object.entries(pathsRaw)) {
    paths[path] = isSpecRecord(item) ? convertPathItemToOas3(item, globals) : item;
  }

  const components: Record<string, unknown> = {
    schemas: isSpecRecord(doc['definitions']) ? cloneSpecValue(doc['definitions']) : {},
  };

  const securitySchemes = convertSecurityDefinitionsToOas3(doc['securityDefinitions']);
  if (Object.keys(securitySchemes).length > 0) {
    components['securitySchemes'] = securitySchemes;
  }

  const parameters = convertRootParametersToOas3(doc['parameters']);
  if (Object.keys(parameters).length > 0) {
    components['parameters'] = parameters;
  }

  const responses = convertRootResponsesToOas3(doc['responses']);
  if (Object.keys(responses).length > 0) {
    components['responses'] = responses;
  }

  const document: Record<string, unknown> = {
    info: isSpecRecord(doc['info']) ? cloneSpecValue(doc['info']) : {},
    paths,
    components,
    servers: serversFromSwagger2(doc),
  };

  if (Array.isArray(doc['tags'])) {
    document['tags'] = cloneSpecValue(doc['tags']);
  }
  if (Array.isArray(doc['security'])) {
    document['security'] = cloneSpecValue(doc['security']);
  }

  const withNullable = convertNullableToOas3(document) as Record<string, unknown>;
  const canonical = rewriteRefsToCanonical(withNullable) as Record<string, unknown>;

  return {
    identity,
    document: canonical,
    passthrough: collectPassthrough(doc),
    serversOmitted: false,
  };
}

export function swagger2FromCanonical(
  document: Record<string, unknown>,
  identity: SpecIdentity,
  passthrough: Record<string, unknown> = {},
): Record<string, unknown> {
  const withNullable = convertNullableToSwagger2(cloneSpecValue(document)) as Record<
    string,
    unknown
  >;

  const pathsRaw = isSpecRecord(withNullable['paths']) ? withNullable['paths'] : {};
  const paths: Record<string, unknown> = {};
  for (const [path, item] of Object.entries(pathsRaw)) {
    paths[path] = isSpecRecord(item) ? convertPathItemToSwagger2(item) : item;
  }

  const components = isSpecRecord(withNullable['components']) ? withNullable['components'] : {};
  const definitions = isSpecRecord(components['schemas']) ? components['schemas'] : {};
  const securityDefinitions = convertSecuritySchemesToSwagger2(components['securitySchemes']);
  const parameters = convertRootParametersToSwagger2(components['parameters']);
  const responses = convertRootResponsesToSwagger2(components['responses']);
  const location = serversToSwagger2(withNullable['servers']);

  const native: Record<string, unknown> = {
    swagger: identity.version || '2.0',
    info: isSpecRecord(withNullable['info']) ? withNullable['info'] : {},
  };

  if (location.host) {
    native['host'] = location.host;
  }
  if (location.basePath) {
    native['basePath'] = location.basePath;
  }
  if (location.schemes?.length) {
    native['schemes'] = location.schemes;
  }

  for (const [key, value] of Object.entries(passthrough)) {
    if (key === 'openapi' || key === 'swagger' || key in native) {
      continue;
    }
    native[key] = value;
  }

  native['paths'] = paths;
  if (Object.keys(definitions).length > 0) {
    native['definitions'] = definitions;
  }
  if (Object.keys(parameters).length > 0) {
    native['parameters'] = parameters;
  }
  if (Object.keys(responses).length > 0) {
    native['responses'] = responses;
  }
  if (Object.keys(securityDefinitions).length > 0) {
    native['securityDefinitions'] = securityDefinitions;
  }
  if (Array.isArray(withNullable['security']) && withNullable['security'].length > 0) {
    native['security'] = withNullable['security'];
  }
  if (Array.isArray(withNullable['tags']) && withNullable['tags'].length > 0) {
    native['tags'] = withNullable['tags'];
  }

  return rewriteRefsToSwagger2(native) as Record<string, unknown>;
}
