import {
  inspectModelingGraph,
  assertSafeModelingGraph,
  containsSharedModelingNode,
  MODELING_UNSAFE_MESSAGE,
} from './modeling-graph-safety';
import { buildSchemaFromModel, buildFieldSchema } from './modeling-schema-build';
import { MODELING_SCHEMA_SOURCE } from './modeling-schema-source';
import {
  createEmptySchemaEntryField,
  createEmptyModelingField,
  createModelingFieldId,
  createModelingModelId,
  isCombinationFieldType,
  normalizeModelingModel,
} from './modeling-form';
import type {
  ModelingField,
  ModelingFieldType,
  ModelingModel,
  ModelingSchemasPartition,
} from './modeling-types';
import { MODELING_FIELD_TYPES } from './modeling-types';

/** Keys owned by the Modeling form when rebuilding a component schema. */
const MODEL_SCHEMA_OWNED_KEYS = new Set([
  'type',
  'properties',
  'required',
  'allOf',
  'oneOf',
  'anyOf',
  '$ref',
]);

/** Keys owned by the Modeling form when rebuilding a property / field schema. */
const FIELD_SCHEMA_OWNED_KEYS = new Set([
  'type',
  'properties',
  'required',
  'items',
  'allOf',
  'oneOf',
  'anyOf',
  '$ref',
  'description',
  'format',
  'example',
  'default',
  'readOnly',
  'writeOnly',
  'nullable',
  'deprecated',
  'enum',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
]);

function pickSchemaExtras(
  record: Record<string, unknown>,
  ownedKeys: Iterable<string> = MODEL_SCHEMA_OWNED_KEYS,
): Record<string, unknown> {
  const owned = ownedKeys instanceof Set ? ownedKeys : new Set(ownedKeys);
  const extras: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!owned.has(key)) {
      extras[key] = value;
    }
  }
  return extras;
}

function pickFieldExtras(record: Record<string, unknown>): Record<string, unknown> {
  return pickSchemaExtras(record, FIELD_SCHEMA_OWNED_KEYS);
}

export function partitionSchemasForModeling(
  schemas: Record<string, unknown>,
): ModelingSchemasPartition {
  const safety = inspectModelingGraph(schemas);
  const models: ModelingModel[] = [];
  const passthroughSchemas: Record<string, unknown> = {};

  for (const [name, schema] of Object.entries(schemas)) {
    const model =
      safety.safe && !containsSharedModelingNode(schema, safety.shared)
        ? tryParseModelFromSchema(name, schema)
        : null;
    if (model) {
      models.push(normalizeModelingModel(model));
    } else {
      Object.defineProperty(passthroughSchemas, name, {
        value: schema,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }

  return { models, passthroughSchemas };
}

export function tryParseModelFromSchema(name: string, schema: unknown): ModelingModel | null {
  if (!inspectModelingGraph(schema).safe) return null;
  try {
    const model = parseModelProjection(name, schema);
    if (!model) return null;
    return {
      ...model,
      [MODELING_SCHEMA_SOURCE]: { schema, projection: buildSchemaFromModel(model) },
    };
  } catch (error) {
    if (error instanceof Error && error.message === MODELING_UNSAFE_MESSAGE) return null;
    throw error;
  }
}

function parseModelProjection(name: string, schema: unknown): ModelingModel | null {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return null;
  }

  const record = schema as Record<string, unknown>;

  if (Object.hasOwn(record, '$id')) {
    return null;
  }

  if (
    typeof record['$ref'] === 'string' ||
    (['string', 'integer', 'number', 'boolean'].includes(String(record['type'])) &&
      !['allOf', 'oneOf', 'anyOf'].some((key) => key in record))
  ) {
    const field = parseFieldFromSchema('', record, []);
    if (field.unsupported) return null;
    return {
      id: createModelingModelId(),
      name,
      type: field.type,
      shared: false,
      fields: [{ ...field, isSchema: true }],
      exemple: '',
      schemaExtras: Object.hasOwn(record, 'description')
        ? { description: record['description'] }
        : {},
    };
  }

  for (const keyword of ['allOf', 'oneOf', 'anyOf'] as const) {
    if (Object.prototype.hasOwnProperty.call(record, keyword)) {
      const arr = record[keyword];
      if (!Array.isArray(arr)) {
        return null;
      }
      return {
        id: createModelingModelId(),
        name,
        type: keyword,
        shared: false,
        fields: arr.map((entry, index) => parseCompositionField(entry, index)),
        exemple: '',
        schemaExtras: pickSchemaExtras(record, [keyword]),
      };
    }
  }

  if (record['type'] === 'array') {
    const itemField = Object.hasOwn(record, 'items')
      ? parseFieldFromSchema('items', record['items'], [])
      : null;
    return {
      id: createModelingModelId(),
      name,
      type: 'array',
      shared: false,
      fields: itemField ? [itemField] : [],
      exemple: '',
      schemaExtras: pickSchemaExtras(record),
    };
  }

  if (record['type'] !== 'object' && !record['properties']) {
    return null;
  }

  const propertiesRaw = record['properties'];
  if (!propertiesRaw || typeof propertiesRaw !== 'object' || Array.isArray(propertiesRaw)) {
    if (record['type'] === 'object') {
      return {
        id: createModelingModelId(),
        name,
        type: 'object',
        shared: false,
        fields: [],
        exemple: '',
        schemaExtras: pickSchemaExtras(record),
      };
    }
    return null;
  }

  const requiredList = Array.isArray(record['required'])
    ? record['required'].map((item) => String(item))
    : [];

  const fields: ModelingField[] = [];
  for (const [propName, propSchema] of Object.entries(propertiesRaw as Record<string, unknown>)) {
    const field = parseFieldFromSchema(propName, propSchema, requiredList);
    if (field) {
      fields.push(field);
    }
  }

  return {
    id: createModelingModelId(),
    name,
    type: 'object',
    shared: false,
    fields,
    exemple: '',
    schemaExtras: pickSchemaExtras(record),
  };
}

function parseCompositionField(entry: unknown, index: number): ModelingField {
  const parsed = parseFieldFromSchema('', entry, []) ?? createEmptySchemaEntryField();
  return normalizeCompositionSchemaField(parsed, index);
}

function normalizeCompositionSchemaField(field: ModelingField, _index: number): ModelingField {
  if (field.type === 'model') {
    return { ...field, name: '', isSchema: true };
  }
  if (isCombinationFieldType(field.type)) {
    return {
      ...field,
      name: '',
      isSchema: true,
      children: (field.children ?? []).map((child, childIndex) =>
        normalizeCompositionSchemaField(child, childIndex),
      ),
    };
  }
  return {
    ...field,
    name: '',
    isSchema: true,
  };
}

/** Parse one safely bounded anonymous schema using the same field projection as nested schemas. */
export function parseModelingSchemaField(schema: unknown): ModelingField {
  assertSafeModelingGraph(schema);
  return { ...parseFieldFromSchema('', schema, []), isSchema: true };
}

function parseFieldFromSchema(
  name: string,
  schema: unknown,
  requiredList: string[],
): ModelingField {
  const record =
    schema && typeof schema === 'object' && !Array.isArray(schema)
      ? (schema as Record<string, unknown>)
      : null;
  const type = record?.['type'];
  const supported =
    record &&
    !Object.hasOwn(record, '$id') &&
    typeof record['exclusiveMinimum'] !== 'number' &&
    typeof record['exclusiveMaximum'] !== 'number' &&
    !Array.isArray(type) &&
    (MODELING_FIELD_TYPES.includes(type as ModelingFieldType) ||
      !!record['$ref'] ||
      !!record['properties'] ||
      ['allOf', 'oneOf', 'anyOf'].some((key) => key in record));
  const field = supported ? parseFieldProjection(name, schema, requiredList) : null;
  const projection = field ?? {
    ...createEmptyModelingField(),
    name,
    required: requiredList.includes(name),
    unsupported: true,
  };
  return {
    ...projection,
    [MODELING_SCHEMA_SOURCE]: { schema, projection: field ? buildFieldSchema(field) : {} },
  };
}

function parseFieldProjection(
  name: string,
  schema: unknown,
  requiredList: string[],
): ModelingField | null {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return null;
  }

  const record = schema as Record<string, unknown>;

  if (record['$ref']) {
    return {
      id: createModelingFieldId(),
      name,
      type: 'model',
      required: requiredList.includes(name),
      readOnly: false,
      writeOnly: false,
      nullable: false,
      deprecated: false,
      description: readString(record['description']),
      format: '',
      example: '',
      fieldDefault: '',
      enumText: '',
      minimum: '',
      maximum: '',
      exclusiveMinimum: false,
      exclusiveMaximum: false,
      multipleOf: '',
      minLength: '',
      maxLength: '',
      pattern: '',
      schemaRef: readString(record['$ref']),
      fieldExtras: pickSchemaExtras(record, ['$ref']),
    };
  }

  for (const keyword of ['allOf', 'oneOf', 'anyOf'] as const) {
    if (Object.prototype.hasOwnProperty.call(record, keyword)) {
      const arr = record[keyword];
      const children = Array.isArray(arr)
        ? arr.map((entry, index) => parseCompositionField(entry, index))
        : [];
      return {
        id: createModelingFieldId(),
        name,
        type: keyword,
        required: requiredList.includes(name),
        readOnly: !!record['readOnly'],
        writeOnly: !!record['writeOnly'],
        nullable: record['nullable'] === true || record['x-nullable'] === true,
        deprecated: record['deprecated'] === true,
        description: readString(record['description']),
        format: typeof record['format'] === 'string' ? record['format'] : '',
        example: stringifyExample(record['example']),
        fieldDefault: stringifyExample(record['default']),
        enumText: readEnumText(record['enum']),
        minimum: readNumericConstraint(record['minimum']),
        maximum: readNumericConstraint(record['maximum']),
        exclusiveMinimum: record['exclusiveMinimum'] === true,
        exclusiveMaximum: record['exclusiveMaximum'] === true,
        multipleOf: readNumericConstraint(record['multipleOf']),
        minLength: readNumericConstraint(record['minLength']),
        maxLength: readNumericConstraint(record['maxLength']),
        pattern: readString(record['pattern']),
        children,
        fieldExtras: pickSchemaExtras(
          record,
          [...FIELD_SCHEMA_OWNED_KEYS].filter(
            (key) =>
              !['type', 'properties', 'required', 'allOf', 'oneOf', 'anyOf'].includes(key) ||
              key === keyword,
          ),
        ),
      };
    }
  }

  const type = readString(record['type']) || (record['properties'] ? 'object' : 'string');
  const field: ModelingField = {
    id: createModelingFieldId(),
    name,
    type: normalizeFieldType(type),
    required: requiredList.includes(name),
    readOnly: !!record['readOnly'],
    writeOnly: !!record['writeOnly'],
    nullable: record['nullable'] === true || record['x-nullable'] === true,
    deprecated: record['deprecated'] === true,
    description: readString(record['description']),
    format: typeof record['format'] === 'string' ? record['format'] : '',
    example: stringifyExample(record['example']),
    fieldDefault: stringifyExample(record['default']),
    enumText: readEnumText(record['enum']),
    minimum: readNumericConstraint(record['minimum']),
    maximum: readNumericConstraint(record['maximum']),
    exclusiveMinimum: record['exclusiveMinimum'] === true,
    exclusiveMaximum: record['exclusiveMaximum'] === true,
    multipleOf: readNumericConstraint(record['multipleOf']),
    minLength: readNumericConstraint(record['minLength']),
    maxLength: readNumericConstraint(record['maxLength']),
    pattern: readString(record['pattern']),
    fieldExtras: pickFieldExtras(record),
  };

  if (type === 'object' && record['properties']) {
    const nestedRequired = Array.isArray(record['required'])
      ? record['required'].map((item) => String(item))
      : [];
    const props = record['properties'] as Record<string, unknown>;
    field.children = Object.entries(props)
      .map(([childName, childSchema]) =>
        parseFieldFromSchema(childName, childSchema, nestedRequired),
      )
      .filter((child): child is ModelingField => child !== null);
  }

  if (type === 'array' && Object.hasOwn(record, 'items')) {
    const itemField = parseFieldFromSchema('items', record['items'], []);
    field.children = itemField ? [itemField] : [];
  }

  return field;
}

function readEnumText(value: unknown): string {
  if (!Array.isArray(value)) {
    return '';
  }

  return value.map((entry) => stringifyExample(entry)).join('\n');
}

function readNumericConstraint(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    return '';
  }

  return String(value);
}

function normalizeFieldType(type: string): ModelingFieldType {
  const lower = type.toLowerCase();
  if (MODELING_FIELD_TYPES.includes(lower as ModelingFieldType)) {
    return lower as ModelingFieldType;
  }
  return 'string';
}

function readString(value: unknown): string {
  return value == null ? '' : String(value).trim();
}

function stringifyExample(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
