import { assertSafeModelingGraph } from './modeling-graph-safety';
import type {
  ModelingField,
  ModelingFieldType,
  ModelingModel,
  ModelingModelType,
} from './modeling-types';

export function createModelingFieldId(): string {
  return `field-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createModelingModelId(): string {
  return `model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyModelingField(): ModelingField {
  return {
    id: createModelingFieldId(),
    name: '',
    type: 'string',
    required: false,
    readOnly: false,
    writeOnly: false,
    nullable: false,
    deprecated: false,
    description: '',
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
    expanded: true,
  };
}

/** Default child under allOf/oneOf/anyOf (template: type object + isSchema). */
export function createEmptySchemaEntryField(): ModelingField {
  return {
    id: createModelingFieldId(),
    name: '',
    type: 'object',
    required: false,
    readOnly: false,
    writeOnly: false,
    nullable: false,
    deprecated: false,
    description: '',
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
    children: [],
    expanded: true,
    isSchema: true,
  };
}

/** Ensures legacy or partial field objects have every schema constraint key. */
export function normalizeModelingField(field: ModelingField): ModelingField {
  assertSafeModelingGraph(field);
  const defaults = createEmptyModelingField();

  return {
    ...defaults,
    ...field,
    description: field.description ?? defaults.description,
    format: field.format ?? defaults.format,
    example: field.example ?? defaults.example,
    fieldDefault: field.fieldDefault ?? defaults.fieldDefault,
    enumText: field.enumText ?? defaults.enumText,
    minimum: field.minimum ?? defaults.minimum,
    maximum: field.maximum ?? defaults.maximum,
    multipleOf: field.multipleOf ?? defaults.multipleOf,
    minLength: field.minLength ?? defaults.minLength,
    maxLength: field.maxLength ?? defaults.maxLength,
    pattern: field.pattern ?? defaults.pattern,
    readOnly: field.readOnly ?? defaults.readOnly,
    writeOnly: field.writeOnly ?? defaults.writeOnly,
    nullable: field.nullable ?? defaults.nullable,
    deprecated: field.deprecated ?? defaults.deprecated,
    exclusiveMinimum: field.exclusiveMinimum ?? defaults.exclusiveMinimum,
    exclusiveMaximum: field.exclusiveMaximum ?? defaults.exclusiveMaximum,
    fieldExtras: { ...(field.fieldExtras ?? {}) },
    children: field.children?.map(normalizeModelingField),
  };
}

export function normalizeModelingModel(model: ModelingModel): ModelingModel {
  assertSafeModelingGraph(model);
  return {
    ...model,
    schemaExtras: { ...(model.schemaExtras ?? {}) },
    fields: model.fields.map(normalizeModelingField),
  };
}

/** These model roots use one schema slot, never synthetic object properties. */
export function isLeafModelingModelType(type: ModelingModelType): boolean {
  return ['string', 'integer', 'number', 'boolean', 'model'].includes(type);
}

export function isCombinationFieldType(type: ModelingFieldType | ModelingModelType): boolean {
  return type === 'allOf' || type === 'oneOf' || type === 'anyOf';
}

export function fieldTypeAllowsChildren(type: ModelingFieldType | ModelingModelType): boolean {
  return type === 'object' || type === 'array' || isCombinationFieldType(type);
}

/** When a field becomes a composition keyword, its children turn into schema slots. */
export function convertFieldsToSchemaEntries(children: ModelingField[]): ModelingField[] {
  return children.map((child) => ({
    ...child,
    name: '',
    isSchema: true,
  }));
}

/** When the model switches to/from a composition root type, adjust root fields. */
export function convertRootFieldsForModelCombination(
  fields: ModelingField[],
  modelCombines: boolean,
): ModelingField[] {
  if (!modelCombines) {
    return fields.map(({ isSchema: _isSchema, ...field }) => field);
  }
  return fields.map((field) => ({
    ...field,
    isSchema: true,
    name: '',
  }));
}

export function fieldTypeTreeLabel(field: ModelingField): string {
  assertSafeModelingGraph(field);
  if (field.unsupported) return 'Unsupported schema (Code Editor)';
  if (field.type === 'array') {
    const item = field.children?.[0];
    if (!item) {
      return 'array[]';
    }
    return `array[${fieldTypeTreeLabel(item)}]`;
  }
  let label: string;
  if (field.type !== 'model') {
    label = field.type || 'string';
  } else {
    const ref = (field.schemaRef ?? '').trim();
    if (!ref) {
      label = 'model';
    } else {
      const segment = ref.split('/').pop();
      label = segment || 'model';
    }
  }
  const format = field.format.trim();
  return format ? `${label}<${format}>` : label;
}

/** New model from UI (no default fields; user adds properties in the tree). */
export function createNewModelingModel(name = 'Model1'): ModelingModel {
  return {
    id: createModelingModelId(),
    name,
    type: 'object',
    shared: false,
    fields: [],
    exemple: '',
    schemaExtras: {},
  };
}
