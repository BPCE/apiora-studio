import { isSpecRecord } from './spec-record';

/** Petstore / editor convention: document tags sit with servers, not after components. */
const OPENAPI_ROOT_KEY_ORDER = [
  'openapi',
  'swagger',
  'info',
  'jsonSchemaDialect',
  'servers',
  'tags',
  'paths',
  'webhooks',
  'components',
  'definitions',
  'parameters',
  'responses',
  'securityDefinitions',
  'security',
  'externalDocs',
] as const;

/** OpenAPI Operation Object lists `tags` first. */
const OPENAPI_OPERATION_KEY_ORDER = [
  'tags',
  'summary',
  'description',
  'externalDocs',
  'operationId',
  'parameters',
  'requestBody',
  'responses',
  'callbacks',
  'deprecated',
  'security',
  'servers',
] as const;

const HTTP_METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);

function orderKeys(
  record: Record<string, unknown>,
  preferred: readonly string[],
): Record<string, unknown> {
  const ordered: Record<string, unknown> = {};
  for (const key of preferred) {
    if (key in record) {
      ordered[key] = record[key];
    }
  }
  for (const [key, value] of Object.entries(record)) {
    if (!(key in ordered)) {
      ordered[key] = value;
    }
  }
  return ordered;
}

function orderOperationKeys(operation: Record<string, unknown>): Record<string, unknown> {
  return orderKeys(operation, OPENAPI_OPERATION_KEY_ORDER);
}

function orderPathItem(item: unknown): unknown {
  if (!isSpecRecord(item)) {
    return item;
  }

  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    next[key] =
      HTTP_METHODS.has(key.toLowerCase()) && isSpecRecord(value)
        ? orderOperationKeys(value)
        : value;
  }
  return next;
}

function omitFalseDeprecated(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(omitFalseDeprecated);
  }
  if (!isSpecRecord(value)) {
    return value;
  }

  const next: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value)) {
    if (key === 'deprecated' && nested !== true) {
      continue;
    }
    next[key] = omitFalseDeprecated(nested);
  }
  return next;
}

function pruneEmptyMappingKey(doc: Record<string, unknown>, key: string): void {
  const value = doc[key];
  if (isSpecRecord(value) && Object.keys(value).length === 0) {
    delete doc[key];
  }
}

function pruneEmptyComponents(doc: Record<string, unknown>): Record<string, unknown> {
  const next = { ...doc };
  pruneEmptyMappingKey(next, 'definitions');
  pruneEmptyMappingKey(next, 'securityDefinitions');

  const components = next['components'];
  if (!isSpecRecord(components)) {
    return next;
  }

  const nextComponents = { ...components };
  pruneEmptyMappingKey(nextComponents, 'schemas');

  if (Object.keys(nextComponents).length === 0) {
    delete next['components'];
  } else {
    next['components'] = nextComponents;
  }
  return next;
}

/**
 * Stable OpenAPI key order for YAML dumps: root `tags` after `servers` and
 * before `paths`; operation `tags` first on each operation.
 */
export function orderOpenApiDocumentKeys(doc: Record<string, unknown>): Record<string, unknown> {
  const ordered = orderKeys(doc, OPENAPI_ROOT_KEY_ORDER);
  const paths = ordered['paths'];
  if (isSpecRecord(paths)) {
    const nextPaths: Record<string, unknown> = {};
    for (const [path, item] of Object.entries(paths)) {
      nextPaths[path] = orderPathItem(item);
    }
    ordered['paths'] = nextPaths;
  }
  return ordered;
}

/** Drop empty `schemas: {}` and `deprecated: false` before writing YAML. */
export function prepareOpenApiDocumentForDump(
  doc: Record<string, unknown>,
): Record<string, unknown> {
  return orderOpenApiDocumentKeys(
    pruneEmptyComponents(omitFalseDeprecated(doc) as Record<string, unknown>),
  );
}
