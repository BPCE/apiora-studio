import {
  createEmptyModelingEndpointSchemaDoc,
  endpointKeyFromParts,
  isModelingEndpointSchemaDocEmpty,
  methodUsesRequestBody,
  modelingEndpointSchemaFromOpenApiSchema,
  normalizeModelingEndpointSchemaDoc,
  parseModelingEndpointSchemaDoc,
  type ModelingEndpointSchemaDoc,
} from './modeling-endpoint-schema';
import { listOpenApiPathMethods } from './paths';

export const APIORA_MODELING_ENDPOINT_SCHEMAS_VERSION = 1;

export interface ModelingEndpointSchemasDoc {
  apioraModelingEndpointSchemasVersion: number;
  schemas: Record<string, ModelingEndpointSchemaDoc>;
}

export function createEmptyModelingEndpointSchemasDoc(): ModelingEndpointSchemasDoc {
  return {
    apioraModelingEndpointSchemasVersion: APIORA_MODELING_ENDPOINT_SCHEMAS_VERSION,
    schemas: {},
  };
}

export function parseModelingEndpointSchemasPayload(raw: unknown): ModelingEndpointSchemasDoc {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyModelingEndpointSchemasDoc();
  }

  const record = raw as Record<string, unknown>;
  const schemasRaw = record['schemas'];
  const schemas: Record<string, ModelingEndpointSchemaDoc> = {};

  if (schemasRaw && typeof schemasRaw === 'object' && !Array.isArray(schemasRaw)) {
    for (const [key, value] of Object.entries(schemasRaw as Record<string, unknown>)) {
      const parsed = parseModelingEndpointSchemaDoc(value);
      if (parsed) {
        schemas[key] = parsed;
      }
    }
  }

  return {
    apioraModelingEndpointSchemasVersion: APIORA_MODELING_ENDPOINT_SCHEMAS_VERSION,
    schemas,
  };
}

export function serializeModelingEndpointSchemasForExtension(
  doc: ModelingEndpointSchemasDoc,
): Record<string, unknown> {
  const schemas: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc.schemas)) {
    schemas[key] = normalizeModelingEndpointSchemaDoc(value);
  }
  return {
    apioraModelingEndpointSchemasVersion: APIORA_MODELING_ENDPOINT_SCHEMAS_VERSION,
    schemas,
  };
}

export function getModelingEndpointSchema(
  doc: ModelingEndpointSchemasDoc,
  endpointKey: string,
): ModelingEndpointSchemaDoc | null {
  const key = endpointKey.trim();
  if (!key) {
    return null;
  }
  return doc.schemas[key] ?? null;
}

export function ensureModelingEndpointSchema(
  doc: ModelingEndpointSchemasDoc,
  endpointKey: string,
): ModelingEndpointSchemaDoc {
  const key = endpointKey.trim();
  if (!doc.schemas[key]) {
    doc.schemas[key] = createEmptyModelingEndpointSchemaDoc();
  }
  return doc.schemas[key];
}

export type ModelingEndpointSchemaKind = 'requestBody' | 'response';

/**
 * Fill empty modeling request/response schemas from OpenAPI `paths`.
 * Imported specs have no x-apiora modeling extension; without this the UI
 * shows an empty `object {0}` even when the operation already has a $ref body.
 */
export function hydrateModelingEndpointSchemasFromOpenApiPaths(
  doc: ModelingEndpointSchemasDoc,
  pathsRaw: unknown,
  kind: ModelingEndpointSchemaKind,
  preferNative = false,
): ModelingEndpointSchemasDoc {
  if (!pathsRaw || typeof pathsRaw !== 'object' || Array.isArray(pathsRaw)) {
    return doc;
  }

  const schemas = { ...doc.schemas };
  let changed = false;

  for (const [rawPath, pathItem] of Object.entries(pathsRaw as Record<string, unknown>)) {
    if (!pathItem || typeof pathItem !== 'object' || Array.isArray(pathItem)) {
      continue;
    }
    const path = normalizePathKey(rawPath);
    if (!path) {
      continue;
    }

    const item = pathItem as Record<string, unknown>;
    for (const method of listOpenApiPathMethods(item)) {
      if (kind === 'requestBody' && !methodUsesRequestBody(method)) {
        continue;
      }

      const operation = item[method.toLowerCase()];
      if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
        continue;
      }

      const schema =
        kind === 'requestBody'
          ? pickRequestBodySchema(operation as Record<string, unknown>)
          : pickSuccessResponseSchema(operation as Record<string, unknown>);
      const converted = modelingEndpointSchemaFromOpenApiSchema(schema);
      if (!converted) {
        continue;
      }

      const key = endpointKeyFromParts(method, path);
      const existing = schemas[key];
      if (existing && !isModelingEndpointSchemaDocEmpty(existing) && !preferNative) {
        continue;
      }
      schemas[key] = { ...converted, exemple: existing?.exemple ?? converted.exemple };
      changed = true;
    }
  }

  return changed ? { ...doc, schemas } : doc;
}

function normalizePathKey(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) {
    return '';
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function schemaFromMedia(media: unknown): unknown {
  if (!media || typeof media !== 'object' || Array.isArray(media)) {
    return null;
  }
  return (media as Record<string, unknown>)['schema'] ?? null;
}

function pickSchemaFromContent(content: unknown): unknown {
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    return null;
  }

  const record = content as Record<string, unknown>;
  const preferred = ['application/json', 'application/vnd.api+json'];
  for (const type of preferred) {
    const schema = schemaFromMedia(record[type]);
    if (schema !== null && schema !== undefined) {
      return schema;
    }
  }

  for (const [type, media] of Object.entries(record)) {
    if (!type.toLowerCase().includes('json')) {
      continue;
    }
    const schema = schemaFromMedia(media);
    if (schema !== null && schema !== undefined) {
      return schema;
    }
  }

  for (const media of Object.values(record)) {
    const schema = schemaFromMedia(media);
    if (schema !== null && schema !== undefined) {
      return schema;
    }
  }

  return null;
}

function pickRequestBodySchema(operation: Record<string, unknown>): unknown {
  const requestBody = operation['requestBody'];
  if (!requestBody || typeof requestBody !== 'object' || Array.isArray(requestBody)) {
    return null;
  }
  return pickSchemaFromContent((requestBody as Record<string, unknown>)['content']);
}

function pickSuccessResponseSchema(operation: Record<string, unknown>): unknown {
  const responses = operation['responses'];
  if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
    return null;
  }

  const record = responses as Record<string, unknown>;
  const preferred = ['200', '201', '202'];

  for (const code of preferred) {
    const schema = schemaFromResponse(record[code]);
    if (schema !== null && schema !== undefined) {
      return schema;
    }
  }

  const codes = Object.keys(record).sort();
  for (const code of codes) {
    if (!/^2\d\d$/.test(code)) {
      continue;
    }
    const schema = schemaFromResponse(record[code]);
    if (schema !== null && schema !== undefined) {
      return schema;
    }
  }

  return null;
}

function schemaFromResponse(response: unknown): unknown {
  if (!response || typeof response !== 'object' || Array.isArray(response)) {
    return null;
  }
  return pickSchemaFromContent((response as Record<string, unknown>)['content']);
}
