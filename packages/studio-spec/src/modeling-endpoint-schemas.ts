import {
  createEmptyModelingEndpointSchemaDoc,
  normalizeModelingEndpointSchemaDoc,
  parseModelingEndpointSchemaDoc,
  type ModelingEndpointSchemaDoc,
} from "./modeling-endpoint-schema";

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

export function parseModelingEndpointSchemasPayload(
  raw: unknown,
): ModelingEndpointSchemasDoc {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createEmptyModelingEndpointSchemasDoc();
  }

  const record = raw as Record<string, unknown>;
  const schemasRaw = record["schemas"];
  const schemas: Record<string, ModelingEndpointSchemaDoc> = {};

  if (
    schemasRaw &&
    typeof schemasRaw === "object" &&
    !Array.isArray(schemasRaw)
  ) {
    for (const [key, value] of Object.entries(
      schemasRaw as Record<string, unknown>,
    )) {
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
