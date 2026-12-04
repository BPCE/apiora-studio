import { MODELING_SCHEMA_SOURCE, type ModelingSchemaSource } from './modeling-schema-source';
import {
  buildSchemaFromModel,
  isSwaggerPlaceholderSchema,
  normalizeModelingField,
  tryParseModelFromSchema,
  type ModelingField,
  type ModelingModelType,
} from './modeling';

export type ModelingEndpointSchemaSourceMode = 'inline' | 'ref';

export interface ModelingEndpointSchemaDoc {
  [MODELING_SCHEMA_SOURCE]?: ModelingSchemaSource;
  unsupported?: boolean;
  sourceMode: ModelingEndpointSchemaSourceMode;
  schemaRef: string;
  type: ModelingModelType;
  fields: ModelingField[];
  exemple: string;
  /**
   * Top-level schema keys the form does not edit (title, description, xml, x-*, …).
   * Kept so inline request/response rebuilds stay aligned with imported contracts.
   */
  schemaExtras?: Record<string, unknown>;
}

export function createEmptyModelingEndpointSchemaDoc(): ModelingEndpointSchemaDoc {
  return {
    sourceMode: 'inline',
    schemaRef: '',
    type: 'object',
    fields: [],
    exemple: '',
    schemaExtras: {},
  };
}

export function endpointKeyFromParts(method: string, path: string): string {
  return `${String(method || 'GET').toUpperCase()}:${String(path || '/').trim()}`;
}

export function methodUsesRequestBody(method: string): boolean {
  const m = String(method || '').toUpperCase();
  return m === 'POST' || m === 'PUT' || m === 'PATCH';
}

export function defaultResponseCodeForMethod(method: string): string {
  return String(method || '').toUpperCase() === 'POST' ? '201' : '200';
}

export function normalizeModelingEndpointSchemaDoc(
  doc: ModelingEndpointSchemaDoc,
): ModelingEndpointSchemaDoc {
  return {
    [MODELING_SCHEMA_SOURCE]: doc[MODELING_SCHEMA_SOURCE],
    ...(doc.unsupported ? { unsupported: true } : {}),
    sourceMode: doc.sourceMode === 'ref' ? 'ref' : 'inline',
    schemaRef: doc.schemaRef ?? '',
    type: doc.type ?? 'object',
    fields: (doc.fields ?? []).map((field) => normalizeModelingField(field)),
    exemple: doc.exemple ?? '',
    schemaExtras: { ...(doc.schemaExtras ?? {}) },
  };
}

export function isModelingEndpointSchemaDocEmpty(
  doc: ModelingEndpointSchemaDoc | null | undefined,
): boolean {
  if (!doc) {
    return true;
  }
  if (doc.unsupported) return false;
  if (doc.sourceMode === 'ref') {
    return !doc.schemaRef.trim();
  }
  return !doc.fields || doc.fields.length === 0;
}

export function modelingEndpointSchemaLabel(
  doc: ModelingEndpointSchemaDoc | null | undefined,
): string {
  if (!doc || isModelingEndpointSchemaDocEmpty(doc)) {
    return '';
  }
  if (doc.sourceMode === 'ref') {
    return doc.schemaRef.trim();
  }
  return 'Inline schema';
}

export function buildOpenApiSchemaFromModelingEndpointDoc(
  doc: ModelingEndpointSchemaDoc | null | undefined,
): Record<string, unknown> | boolean | null {
  if (doc?.unsupported && doc[MODELING_SCHEMA_SOURCE])
    return doc[MODELING_SCHEMA_SOURCE].schema as boolean;
  if (!doc || isModelingEndpointSchemaDocEmpty(doc)) {
    return null;
  }

  if (doc.sourceMode === 'ref') {
    const ref = doc.schemaRef.trim();
    return ref ? { ...doc.schemaExtras, $ref: ref } : null;
  }

  const built = buildSchemaFromModel({
    [MODELING_SCHEMA_SOURCE]: doc[MODELING_SCHEMA_SOURCE],
    id: 'endpoint-schema',
    name: 'EndpointSchema',
    type: doc.type || 'object',
    shared: false,
    fields: doc.fields,
    exemple: doc.exemple,
    schemaExtras: doc.schemaExtras,
  });

  if (isSwaggerPlaceholderSchema(built)) {
    return null;
  }

  return built;
}

export function parseModelingEndpointSchemaDoc(raw: unknown): ModelingEndpointSchemaDoc | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const sourceMode = record['sourceMode'] === 'ref' ? 'ref' : 'inline';
  const fieldsRaw = record['fields'];
  const fields = Array.isArray(fieldsRaw)
    ? fieldsRaw
        .map((entry) => {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
            return null;
          }
          return normalizeModelingField(entry as ModelingField);
        })
        .filter((field): field is ModelingField => field !== null)
    : [];

  const typeRaw = String(record['type'] ?? 'object');
  const type: ModelingModelType =
    typeRaw === 'allOf' ||
    typeRaw === 'oneOf' ||
    typeRaw === 'anyOf' ||
    typeRaw === 'array' ||
    typeRaw === 'object'
      ? typeRaw
      : 'object';

  const extrasRaw = record['schemaExtras'];
  const schemaExtras =
    extrasRaw && typeof extrasRaw === 'object' && !Array.isArray(extrasRaw)
      ? { ...(extrasRaw as Record<string, unknown>) }
      : {};

  return normalizeModelingEndpointSchemaDoc({
    sourceMode,
    schemaRef: String(record['schemaRef'] ?? ''),
    type,
    fields,
    exemple: String(record['exemple'] ?? ''),
    schemaExtras,
  });
}

/** Convert an OpenAPI request/response schema into a modeling endpoint schema. */
export function modelingEndpointSchemaFromOpenApiSchema(
  schema: unknown,
): ModelingEndpointSchemaDoc | null {
  if (typeof schema === 'boolean')
    return {
      ...createEmptyModelingEndpointSchemaDoc(),
      unsupported: true,
      [MODELING_SCHEMA_SOURCE]: { schema, projection: {} },
    };
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return null;
  }

  const record = schema as Record<string, unknown>;
  const ref = record['$ref'];
  if (typeof ref === 'string' && ref.trim()) {
    return normalizeModelingEndpointSchemaDoc({
      sourceMode: 'ref',
      schemaRef: ref.trim(),
      type: 'object',
      fields: [],
      exemple: '',
      schemaExtras: Object.fromEntries(Object.entries(record).filter(([key]) => key !== '$ref')),
    });
  }

  const hasArray = record['type'] === 'array' && record['items'] != null;
  const hasComposition = ['allOf', 'oneOf', 'anyOf'].some((keyword) =>
    Array.isArray(record[keyword]),
  );
  const propertiesRaw = record['properties'];
  const hasProperties =
    !!propertiesRaw &&
    typeof propertiesRaw === 'object' &&
    !Array.isArray(propertiesRaw) &&
    Object.keys(propertiesRaw as Record<string, unknown>).length > 0;

  if (!hasComposition && !hasProperties && !hasArray) {
    return null;
  }

  const model = tryParseModelFromSchema('EndpointSchema', schema);
  if (!model) {
    return null;
  }

  return normalizeModelingEndpointSchemaDoc({
    sourceMode: 'inline',
    schemaRef: '',
    [MODELING_SCHEMA_SOURCE]: model[MODELING_SCHEMA_SOURCE],
    type: model.type,
    fields: model.fields,
    exemple: model.exemple,
    schemaExtras: model.schemaExtras,
  });
}
