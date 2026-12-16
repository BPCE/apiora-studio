import { assertSafeModelingGraph } from './modeling-graph-safety';
import { MODELING_SCHEMA_SOURCE, preserveModelingSchema } from './modeling-schema-source';
import { isLeafModelingModelType, normalizeModelingField } from './modeling-form';
import type { ModelingField, ModelingFieldType, ModelingModel } from './modeling-types';

export function buildSchemasFromModels(
  models: ModelingModel[],
  passthroughSchemas: Record<string, unknown> = {},
): Record<string, unknown> {
  const schemas: Record<string, unknown> = { ...passthroughSchemas };

  for (const model of models) {
    const key = model.name.trim();
    if (!key) {
      continue;
    }
    defineSchemaKey(schemas, key, buildSchemaFromModel(model));
  }

  return schemas;
}

export function buildSchemaFromModel(model: ModelingModel): Record<string, unknown> {
  assertSafeModelingGraph(model);
  const projection = buildModelProjection(model);
  const source = model[MODELING_SCHEMA_SOURCE];
  return (
    source ? preserveModelingSchema(source.schema, source.projection, projection) : projection
  ) as Record<string, unknown>;
}

function buildModelProjection(model: ModelingModel): Record<string, unknown> {
  const modelType = model.type || 'object';
  const extras = { ...(model.schemaExtras ?? {}) };

  if (isLeafModelingModelType(modelType)) {
    const field = model.fields[0];
    const schema = field ? buildFieldSchema(field) : { type: modelType };
    if (typeof schema !== 'object')
      throw new Error('A reusable primitive or reference needs a representable root schema.');
    return { ...schema, ...extras };
  }

  if (modelType === 'allOf' || modelType === 'oneOf' || modelType === 'anyOf') {
    const list = model.fields.map((field) => buildFieldSchema(field));
    return {
      ...extras,
      [modelType]: list.length > 0 ? list : [{ type: 'object' }],
    };
  }

  if (modelType === 'array') {
    const item = model.fields[0];
    return {
      ...extras,
      type: 'array',
      items: item ? buildFieldSchema(item) : { type: 'string' },
    };
  }

  const schema: Record<string, unknown> = {
    ...extras,
    type: 'object',
    properties: {},
    required: [] as string[],
  };

  const properties = schema['properties'] as Record<string, unknown>;
  const required = schema['required'] as string[];

  for (const field of model.fields) {
    const key = field.name.trim();
    if (!key) {
      continue;
    }
    const built = buildFieldSchema(field);
    if (!field[MODELING_SCHEMA_SOURCE] && isSwaggerPlaceholderSchema(built)) {
      continue;
    }
    defineSchemaKey(properties, key, built);
    if (field.required) {
      required.push(key);
    }
  }

  if (required.length === 0) {
    delete schema['required'];
  }

  if (Object.keys(properties).length === 0) {
    delete schema['properties'];
  }

  return schema;
}

export function buildFieldSchema(field: ModelingField): Record<string, unknown> | boolean {
  assertSafeModelingGraph(field);
  const source = field[MODELING_SCHEMA_SOURCE];
  if (source) assertSafeModelingGraph(source.schema);
  if (field.unsupported && source) return source.schema as Record<string, unknown> | boolean;
  const projection = buildFieldProjection(field);
  return (
    source ? preserveModelingSchema(source.schema, source.projection, projection) : projection
  ) as Record<string, unknown>;
}

function buildFieldProjection(field: ModelingField): Record<string, unknown> {
  const normalized = normalizeModelingField(field);
  const extras = { ...(normalized.fieldExtras ?? {}) };

  if (normalized.type === 'object') {
    const schema: Record<string, unknown> = { ...extras, type: 'object' };
    if (normalized.children && normalized.children.length > 0) {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const child of normalized.children) {
        const key = child.name.trim();
        if (!key) {
          continue;
        }
        const built = buildFieldSchema(child);
        if (!child[MODELING_SCHEMA_SOURCE] && isSwaggerPlaceholderSchema(built)) {
          continue;
        }
        defineSchemaKey(properties, key, built);
        if (child.required) {
          required.push(key);
        }
      }
      if (Object.keys(properties).length > 0) {
        schema['properties'] = properties;
      }
      if (required.length > 0) {
        schema['required'] = required;
      }
    }
    applyFieldMeta(schema, normalized);
    return schema;
  }

  if (normalized.type === 'array') {
    const firstChild = normalized.children?.[0];
    const schema: Record<string, unknown> = {
      ...extras,
      type: 'array',
      items: firstChild ? buildFieldSchema(firstChild) : { type: 'string' },
    };
    applyFieldMeta(schema, normalized);
    return schema;
  }

  if (normalized.type === 'allOf' || normalized.type === 'oneOf' || normalized.type === 'anyOf') {
    const inner = (normalized.children ?? []).map((child) => buildFieldSchema(child));
    if (inner.length === 0) {
      const empty: Record<string, unknown> = { ...extras, type: 'object' };
      applyFieldMeta(empty, normalized);
      return empty;
    }
    const schema: Record<string, unknown> = {
      ...extras,
      [normalized.type]: inner,
    };
    applyFieldMeta(schema, normalized);
    return schema;
  }

  if (normalized.type === 'model') {
    const ref = (normalized.schemaRef ?? '').trim();
    if (!ref) {
      return { ...extras };
    }
    return { ...extras, $ref: ref };
  }

  const schema: Record<string, unknown> = {
    ...extras,
    type: normalized.type || 'string',
  };
  applyFieldMeta(schema, normalized);
  return schema;
}

function fieldText(value: string | undefined): string {
  return (value ?? '').trim();
}

function applyFieldMeta(schema: Record<string, unknown>, field: ModelingField): void {
  if (fieldText(field.description)) {
    schema['description'] = fieldText(field.description);
  }
  if (field.format) {
    schema['format'] = field.format;
  }
  if (fieldText(field.example)) {
    const parsed = tryParseExample(field.example);
    schema['example'] = parsed ?? coerceScalarExample(field.example, field.type);
  }
  if (field.readOnly) {
    schema['readOnly'] = true;
  }
  if (field.writeOnly) {
    schema['writeOnly'] = true;
  }
  if (field.nullable) {
    schema['nullable'] = true;
  }
  if (field.deprecated) {
    schema['deprecated'] = true;
  }
  if (fieldText(field.fieldDefault)) {
    const parsedDefault = tryParseExample(field.fieldDefault);
    schema['default'] = parsedDefault ?? coerceScalarExample(field.fieldDefault, field.type);
  }
  if (fieldText(field.enumText)) {
    const values = field.enumText
      .split('\n')
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (values.length > 0) {
      schema['enum'] = values.map((entry) => coerceScalarExample(entry, field.type));
    }
  }
  if (fieldText(field.minimum)) {
    schema['minimum'] = coerceNumericConstraint(field.minimum);
  }
  if (fieldText(field.maximum)) {
    schema['maximum'] = coerceNumericConstraint(field.maximum);
  }
  if (field.exclusiveMinimum) {
    schema['exclusiveMinimum'] = true;
  }
  if (field.exclusiveMaximum) {
    schema['exclusiveMaximum'] = true;
  }
  if (fieldText(field.multipleOf)) {
    schema['multipleOf'] = coerceNumericConstraint(field.multipleOf);
  }
  if (fieldText(field.minLength)) {
    schema['minLength'] = coerceNumericConstraint(field.minLength);
  }
  if (fieldText(field.maxLength)) {
    schema['maxLength'] = coerceNumericConstraint(field.maxLength);
  }
  if (fieldText(field.pattern)) {
    schema['pattern'] = fieldText(field.pattern);
  }
}

function coerceNumericConstraint(value: string): number {
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function coerceScalarExample(value: string, type: ModelingFieldType): unknown {
  const trimmed = value.trim();
  if (!trimmed) {
    return trimmed;
  }

  if (type === 'boolean') {
    if (trimmed === 'true') {
      return true;
    }
    if (trimmed === 'false') {
      return false;
    }
  }

  if (type === 'integer') {
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  if (type === 'number') {
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return trimmed;
}

export function isSwaggerPlaceholderSchema(schema: Record<string, unknown> | boolean): boolean {
  if (typeof schema === 'boolean') return false;
  const s = schema;
  const hasMeta = () =>
    !!(
      s['description'] ||
      s['format'] ||
      s['example'] !== undefined ||
      s['default'] !== undefined ||
      s['readOnly'] ||
      s['writeOnly'] ||
      s['nullable'] ||
      s['deprecated'] ||
      s['enum'] ||
      s['minimum'] !== undefined ||
      s['maximum'] !== undefined ||
      s['exclusiveMinimum'] ||
      s['exclusiveMaximum'] ||
      s['multipleOf'] !== undefined ||
      s['minLength'] !== undefined ||
      s['maxLength'] !== undefined ||
      s['pattern']
    );

  for (const keyword of ['allOf', 'oneOf', 'anyOf']) {
    if (!Object.prototype.hasOwnProperty.call(s, keyword)) {
      continue;
    }
    const arr = s[keyword];
    if (!Array.isArray(arr) || arr.length === 0) {
      return !hasMeta();
    }
    // An empty object is a real alternative: dropping it changes oneOf/anyOf semantics.
    return false;
  }

  if (s['type'] === 'object') {
    const properties = s['properties'] as Record<string, unknown> | undefined;
    if (properties && Object.keys(properties).length > 0) {
      return false;
    }
    const required = s['required'];
    if (Array.isArray(required) && required.length > 0) {
      return false;
    }
    return !hasMeta();
  }

  if (s['type'] === 'array') {
    if (hasMeta()) {
      return false;
    }
    if (!s['items']) {
      return false;
    }
    return isSwaggerPlaceholderSchema(s['items'] as Record<string, unknown>);
  }

  if (s['$ref']) {
    return false;
  }

  return Object.keys(s).length === 0;
}

function tryParseExample(value: string): unknown {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function defineSchemaKey(record: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(record, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}
