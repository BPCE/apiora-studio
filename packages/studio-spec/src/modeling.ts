export const MODELING_FIELD_TYPES = [
  "string",
  "integer",
  "number",
  "boolean",
  "object",
  "array",
  "model",
  "allOf",
  "oneOf",
  "anyOf",
] as const;

export const MODELING_MODEL_TYPES = [
  "object",
  "array",
  "allOf",
  "oneOf",
  "anyOf",
] as const;

export type ModelingFieldType = (typeof MODELING_FIELD_TYPES)[number];
export type ModelingModelType = (typeof MODELING_MODEL_TYPES)[number];

export interface ModelingField {
  id: string;
  name: string;
  type: ModelingFieldType;
  required: boolean;
  readOnly: boolean;
  writeOnly: boolean;
  nullable: boolean;
  deprecated: boolean;
  description: string;
  format: string;
  example: string;
  fieldDefault: string;
  enumText: string;
  minimum: string;
  maximum: string;
  exclusiveMinimum: boolean;
  exclusiveMaximum: boolean;
  multipleOf: string;
  minLength: string;
  maxLength: string;
  pattern: string;
  schemaRef?: string;
  children?: ModelingField[];
  expanded?: boolean;
  /** Composition slot (allOf/oneOf/anyOf child): object schema only, no property name. */
  isSchema?: boolean;
  /**
   * Property-level keys the form does not edit (title, xml, x-*, minItems, …).
   * Kept so Swagger / export stay aligned with the imported contract.
   */
  fieldExtras?: Record<string, unknown>;
}

export interface ModelingModel {
  id: string;
  name: string;
  type: ModelingModelType;
  shared: boolean;
  fields: ModelingField[];
  exemple: string;
  /**
   * Top-level schema keys the form does not edit (title, description, xml, x-*, …).
   * Kept so Swagger / export stay aligned with the imported contract.
   */
  schemaExtras?: Record<string, unknown>;
}

export interface ModelingSchemasPartition {
  models: ModelingModel[];
  passthroughSchemas: Record<string, unknown>;
}

export function createModelingFieldId(): string {
  return `field-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createModelingModelId(): string {
  return `model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyModelingField(): ModelingField {
  return {
    id: createModelingFieldId(),
    name: "",
    type: "string",
    required: false,
    readOnly: false,
    writeOnly: false,
    nullable: false,
    deprecated: false,
    description: "",
    format: "",
    example: "",
    fieldDefault: "",
    enumText: "",
    minimum: "",
    maximum: "",
    exclusiveMinimum: false,
    exclusiveMaximum: false,
    multipleOf: "",
    minLength: "",
    maxLength: "",
    pattern: "",
    expanded: true,
  };
}

/** Default child under allOf/oneOf/anyOf (template: type object + isSchema). */
export function createEmptySchemaEntryField(): ModelingField {
  return {
    id: createModelingFieldId(),
    name: "",
    type: "object",
    required: false,
    readOnly: false,
    writeOnly: false,
    nullable: false,
    deprecated: false,
    description: "",
    format: "",
    example: "",
    fieldDefault: "",
    enumText: "",
    minimum: "",
    maximum: "",
    exclusiveMinimum: false,
    exclusiveMaximum: false,
    multipleOf: "",
    minLength: "",
    maxLength: "",
    pattern: "",
    children: [],
    expanded: true,
    isSchema: true,
  };
}

/** Ensures legacy or partial field objects have every schema constraint key. */
export function normalizeModelingField(field: ModelingField): ModelingField {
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
  return {
    ...model,
    schemaExtras: { ...(model.schemaExtras ?? {}) },
    fields: model.fields.map(normalizeModelingField),
  };
}

export function isCombinationFieldType(
  type: ModelingFieldType | ModelingModelType,
): boolean {
  return type === "allOf" || type === "oneOf" || type === "anyOf";
}

export function fieldTypeAllowsChildren(
  type: ModelingFieldType | ModelingModelType,
): boolean {
  return type === "object" || type === "array" || isCombinationFieldType(type);
}

/** When a field becomes a composition keyword, its children turn into schema slots. */
export function convertFieldsToSchemaEntries(
  children: ModelingField[],
): ModelingField[] {
  return children.map((child) => ({
    ...child,
    name: "",
    isSchema: true,
    schemaRef: undefined,
    type: isCombinationFieldType(child.type) ? child.type : "object",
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
    name: "",
    schemaRef: undefined,
    type: isCombinationFieldType(field.type) ? field.type : "object",
  }));
}

export function fieldTypeTreeLabel(field: ModelingField): string {
  if (field.type === "array") {
    const item = field.children?.[0];
    if (!item) {
      return "array";
    }
    return `${fieldTypeTreeLabel(item)}[]`;
  }
  if (field.type !== "model") {
    return field.type || "string";
  }
  const ref = (field.schemaRef ?? "").trim();
  if (!ref) {
    return "model";
  }
  const segment = ref.split("/").pop();
  return segment || "model";
}

/** New model from UI (no default fields; user adds properties in the tree). */
export function createNewModelingModel(name = "Model1"): ModelingModel {
  return {
    id: createModelingModelId(),
    name,
    type: "object",
    shared: false,
    fields: [],
    exemple: "",
    schemaExtras: {},
  };
}

/** Keys owned by the Modeling form when rebuilding a component schema. */
const MODEL_SCHEMA_OWNED_KEYS = new Set([
  "type",
  "properties",
  "required",
  "allOf",
  "oneOf",
  "anyOf",
  "$ref",
]);

/** Keys owned by the Modeling form when rebuilding a property / field schema. */
const FIELD_SCHEMA_OWNED_KEYS = new Set([
  "type",
  "properties",
  "required",
  "items",
  "allOf",
  "oneOf",
  "anyOf",
  "$ref",
  "description",
  "format",
  "example",
  "default",
  "readOnly",
  "writeOnly",
  "nullable",
  "deprecated",
  "enum",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "pattern",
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
  const models: ModelingModel[] = [];
  const passthroughSchemas: Record<string, unknown> = {};

  for (const [name, schema] of Object.entries(schemas)) {
    const model = tryParseModelFromSchema(name, schema);
    if (model) {
      models.push(normalizeModelingModel(model));
    } else {
      passthroughSchemas[name] = schema;
    }
  }

  return { models, passthroughSchemas };
}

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
    schemas[key] = buildSchemaFromModel(model);
  }

  return schemas;
}

export function tryParseModelFromSchema(
  name: string,
  schema: unknown,
): ModelingModel | null {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return null;
  }

  const record = schema as Record<string, unknown>;

  if (record["$ref"]) {
    return null;
  }

  for (const keyword of ["allOf", "oneOf", "anyOf"] as const) {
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
        exemple: "",
        schemaExtras: pickSchemaExtras(record),
      };
    }
  }

  if (record["type"] === "array") {
    const itemField = record["items"]
      ? parseFieldFromSchema("items", record["items"], [])
      : null;
    return {
      id: createModelingModelId(),
      name,
      type: "array",
      shared: false,
      fields: itemField ? [itemField] : [],
      exemple: "",
      schemaExtras: pickSchemaExtras(record),
    };
  }

  if (record["type"] !== "object" && !record["properties"]) {
    return null;
  }

  const propertiesRaw = record["properties"];
  if (
    !propertiesRaw ||
    typeof propertiesRaw !== "object" ||
    Array.isArray(propertiesRaw)
  ) {
    // Empty object schema (optionally with title/description/xml extras).
    if (record["type"] === "object") {
      return {
        id: createModelingModelId(),
        name,
        type: "object",
        shared: false,
        fields: [createEmptyModelingField()],
        exemple: "",
        schemaExtras: pickSchemaExtras(record),
      };
    }
    return null;
  }

  const requiredList = Array.isArray(record["required"])
    ? record["required"].map((item) => String(item))
    : [];

  const fields: ModelingField[] = [];
  for (const [propName, propSchema] of Object.entries(
    propertiesRaw as Record<string, unknown>,
  )) {
    const field = parseFieldFromSchema(propName, propSchema, requiredList);
    if (field) {
      fields.push(field);
    }
  }

  if (fields.length === 0) {
    return null;
  }

  return {
    id: createModelingModelId(),
    name,
    type: "object",
    shared: false,
    fields,
    exemple: "",
    schemaExtras: pickSchemaExtras(record),
  };
}

export function buildSchemaFromModel(
  model: ModelingModel,
): Record<string, unknown> {
  const modelType = model.type || "object";
  const extras = { ...(model.schemaExtras ?? {}) };

  if (modelType === "allOf" || modelType === "oneOf" || modelType === "anyOf") {
    const list = model.fields
      .map((field) => buildFieldSchema(field))
      .filter((schema) => !isSwaggerPlaceholderSchema(schema));
    return {
      ...extras,
      [modelType]: list.length > 0 ? list : [{ type: "object" }],
    };
  }

  if (modelType === "array") {
    const item = model.fields[0];
    return {
      ...extras,
      type: "array",
      items: item ? buildFieldSchema(item) : { type: "string" },
    };
  }

  const schema: Record<string, unknown> = {
    ...extras,
    type: "object",
    properties: {},
    required: [] as string[],
  };

  const properties = schema["properties"] as Record<string, unknown>;
  const required = schema["required"] as string[];

  for (const field of model.fields) {
    const key = field.name.trim();
    if (!key) {
      continue;
    }
    const built = buildFieldSchema(field);
    if (isSwaggerPlaceholderSchema(built)) {
      continue;
    }
    properties[key] = built;
    if (field.required) {
      required.push(key);
    }
  }

  if (required.length === 0) {
    delete schema["required"];
  }

  if (Object.keys(properties).length === 0) {
    delete schema["properties"];
  }

  return schema;
}

function parseCompositionField(entry: unknown, index: number): ModelingField {
  const parsed =
    parseFieldFromSchema("", entry, []) ?? createEmptySchemaEntryField();
  return normalizeCompositionSchemaField(parsed, index);
}

function normalizeCompositionSchemaField(
  field: ModelingField,
  _index: number,
): ModelingField {
  if (field.type === "model") {
    return { ...field, name: "", isSchema: true };
  }
  if (isCombinationFieldType(field.type)) {
    return {
      ...field,
      name: "",
      isSchema: true,
      children: (field.children ?? []).map((child, childIndex) =>
        normalizeCompositionSchemaField(child, childIndex),
      ),
    };
  }
  return {
    ...field,
    name: "",
    isSchema: true,
    type: "object",
  };
}

function parseFieldFromSchema(
  name: string,
  schema: unknown,
  requiredList: string[],
): ModelingField | null {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return null;
  }

  const record = schema as Record<string, unknown>;

  if (record["$ref"]) {
    return {
      id: createModelingFieldId(),
      name,
      type: "model",
      required: requiredList.includes(name),
      readOnly: false,
      writeOnly: false,
      nullable: false,
      deprecated: false,
      description: readString(record["description"]),
      format: "",
      example: "",
      fieldDefault: "",
      enumText: "",
      minimum: "",
      maximum: "",
      exclusiveMinimum: false,
      exclusiveMaximum: false,
      multipleOf: "",
      minLength: "",
      maxLength: "",
      pattern: "",
      schemaRef: readString(record["$ref"]),
      fieldExtras: pickFieldExtras(record),
    };
  }

  for (const keyword of ["allOf", "oneOf", "anyOf"] as const) {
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
        readOnly: !!record["readOnly"],
        writeOnly: !!record["writeOnly"],
        nullable: record["nullable"] === true || record["x-nullable"] === true,
        deprecated: record["deprecated"] === true,
        description: readString(record["description"]),
        format: readString(record["format"]),
        example: stringifyExample(record["example"]),
        fieldDefault: stringifyExample(record["default"]),
        enumText: readEnumText(record["enum"]),
        minimum: readNumericConstraint(record["minimum"]),
        maximum: readNumericConstraint(record["maximum"]),
        exclusiveMinimum: record["exclusiveMinimum"] === true,
        exclusiveMaximum: record["exclusiveMaximum"] === true,
        multipleOf: readNumericConstraint(record["multipleOf"]),
        minLength: readNumericConstraint(record["minLength"]),
        maxLength: readNumericConstraint(record["maxLength"]),
        pattern: readString(record["pattern"]),
        children,
        fieldExtras: pickFieldExtras(record),
      };
    }
  }

  const type = readString(record["type"]) || "string";
  const field: ModelingField = {
    id: createModelingFieldId(),
    name,
    type: normalizeFieldType(type),
    required: requiredList.includes(name),
    readOnly: !!record["readOnly"],
    writeOnly: !!record["writeOnly"],
    nullable: record["nullable"] === true || record["x-nullable"] === true,
    deprecated: record["deprecated"] === true,
    description: readString(record["description"]),
    format: readString(record["format"]),
    example: stringifyExample(record["example"]),
    fieldDefault: stringifyExample(record["default"]),
    enumText: readEnumText(record["enum"]),
    minimum: readNumericConstraint(record["minimum"]),
    maximum: readNumericConstraint(record["maximum"]),
    exclusiveMinimum: record["exclusiveMinimum"] === true,
    exclusiveMaximum: record["exclusiveMaximum"] === true,
    multipleOf: readNumericConstraint(record["multipleOf"]),
    minLength: readNumericConstraint(record["minLength"]),
    maxLength: readNumericConstraint(record["maxLength"]),
    pattern: readString(record["pattern"]),
    fieldExtras: pickFieldExtras(record),
  };

  if (type === "object" && record["properties"]) {
    const nestedRequired = Array.isArray(record["required"])
      ? record["required"].map((item) => String(item))
      : [];
    const props = record["properties"] as Record<string, unknown>;
    field.children = Object.entries(props)
      .map(([childName, childSchema]) =>
        parseFieldFromSchema(childName, childSchema, nestedRequired),
      )
      .filter((child): child is ModelingField => child !== null);
  }

  if (type === "array" && record["items"]) {
    const itemField = parseFieldFromSchema("items", record["items"], []);
    field.children = itemField ? [itemField] : [];
  }

  return field;
}

function buildFieldSchema(field: ModelingField): Record<string, unknown> {
  const normalized = normalizeModelingField(field);
  const extras = { ...(normalized.fieldExtras ?? {}) };

  if (normalized.type === "object") {
    const schema: Record<string, unknown> = { ...extras, type: "object" };
    if (normalized.children && normalized.children.length > 0) {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const child of normalized.children) {
        const key = child.name.trim();
        if (!key) {
          continue;
        }
        const built = buildFieldSchema(child);
        if (isSwaggerPlaceholderSchema(built)) {
          continue;
        }
        properties[key] = built;
        if (child.required) {
          required.push(key);
        }
      }
      if (Object.keys(properties).length > 0) {
        schema["properties"] = properties;
      }
      if (required.length > 0) {
        schema["required"] = required;
      }
    }
    applyFieldMeta(schema, normalized);
    return schema;
  }

  if (normalized.type === "array") {
    const firstChild = normalized.children?.[0];
    const schema: Record<string, unknown> = {
      ...extras,
      type: "array",
      items: firstChild ? buildFieldSchema(firstChild) : { type: "string" },
    };
    applyFieldMeta(schema, normalized);
    return schema;
  }

  if (
    normalized.type === "allOf" ||
    normalized.type === "oneOf" ||
    normalized.type === "anyOf"
  ) {
    const inner = (normalized.children ?? [])
      .map((child) => buildFieldSchema(child))
      .filter((schema) => !isSwaggerPlaceholderSchema(schema));
    if (inner.length === 0) {
      const empty: Record<string, unknown> = { ...extras, type: "object" };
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

  if (normalized.type === "model") {
    const ref = (normalized.schemaRef ?? "").trim();
    if (!ref) {
      return { ...extras };
    }
    return { ...extras, $ref: ref };
  }

  const schema: Record<string, unknown> = {
    ...extras,
    type: normalized.type || "string",
  };
  applyFieldMeta(schema, normalized);
  return schema;
}

function fieldText(value: string | undefined): string {
  return (value ?? "").trim();
}

function applyFieldMeta(
  schema: Record<string, unknown>,
  field: ModelingField,
): void {
  if (fieldText(field.description)) {
    schema["description"] = fieldText(field.description);
  }
  if (fieldText(field.format)) {
    schema["format"] = fieldText(field.format);
  }
  if (fieldText(field.example)) {
    const parsed = tryParseExample(field.example);
    schema["example"] = parsed ?? coerceScalarExample(field.example, field.type);
  }
  if (field.readOnly) {
    schema["readOnly"] = true;
  }
  if (field.writeOnly) {
    schema["writeOnly"] = true;
  }
  if (field.nullable) {
    schema["nullable"] = true;
  }
  if (field.deprecated) {
    schema["deprecated"] = true;
  }
  if (fieldText(field.fieldDefault)) {
    const parsedDefault = tryParseExample(field.fieldDefault);
    schema["default"] =
      parsedDefault ?? coerceScalarExample(field.fieldDefault, field.type);
  }
  if (fieldText(field.enumText)) {
    const values = field.enumText
      .split("\n")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (values.length > 0) {
      schema["enum"] = values.map((entry) => coerceScalarExample(entry, field.type));
    }
  }
  if (fieldText(field.minimum)) {
    schema["minimum"] = coerceNumericConstraint(field.minimum);
  }
  if (fieldText(field.maximum)) {
    schema["maximum"] = coerceNumericConstraint(field.maximum);
  }
  if (field.exclusiveMinimum) {
    schema["exclusiveMinimum"] = true;
  }
  if (field.exclusiveMaximum) {
    schema["exclusiveMaximum"] = true;
  }
  if (fieldText(field.multipleOf)) {
    schema["multipleOf"] = coerceNumericConstraint(field.multipleOf);
  }
  if (fieldText(field.minLength)) {
    schema["minLength"] = coerceNumericConstraint(field.minLength);
  }
  if (fieldText(field.maxLength)) {
    schema["maxLength"] = coerceNumericConstraint(field.maxLength);
  }
  if (fieldText(field.pattern)) {
    schema["pattern"] = fieldText(field.pattern);
  }
}

function readEnumText(value: unknown): string {
  if (!Array.isArray(value)) {
    return "";
  }

  return value.map((entry) => stringifyExample(entry)).join("\n");
}

function readNumericConstraint(value: unknown): string {
  if (value === undefined || value === null || value === "") {
    return "";
  }

  return String(value);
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

  if (type === "boolean") {
    if (trimmed === "true") {
      return true;
    }
    if (trimmed === "false") {
      return false;
    }
  }

  if (type === "integer") {
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  if (type === "number") {
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return trimmed;
}

export function isSwaggerPlaceholderSchema(schema: Record<string, unknown>): boolean {
  const s = schema;
  const hasMeta = () =>
    !!(
      s["description"] ||
      s["format"] ||
      s["example"] !== undefined ||
      s["default"] !== undefined ||
      s["readOnly"] ||
      s["writeOnly"] ||
      s["nullable"] ||
      s["deprecated"] ||
      s["enum"] ||
      s["minimum"] !== undefined ||
      s["maximum"] !== undefined ||
      s["exclusiveMinimum"] ||
      s["exclusiveMaximum"] ||
      s["multipleOf"] !== undefined ||
      s["minLength"] !== undefined ||
      s["maxLength"] !== undefined ||
      s["pattern"]
    );

  for (const keyword of ["allOf", "oneOf", "anyOf"]) {
    if (!Object.prototype.hasOwnProperty.call(s, keyword)) {
      continue;
    }
    const arr = s[keyword];
    if (!Array.isArray(arr) || arr.length === 0) {
      return !hasMeta();
    }
    const kept = arr.filter(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        !isSwaggerPlaceholderSchema(item as Record<string, unknown>),
    );
    return kept.length === 0 && !hasMeta();
  }

  if (s["type"] === "object") {
    const properties = s["properties"] as Record<string, unknown> | undefined;
    if (properties && Object.keys(properties).length > 0) {
      return false;
    }
    const required = s["required"];
    if (Array.isArray(required) && required.length > 0) {
      return false;
    }
    return !hasMeta();
  }

  if (s["type"] === "array") {
    if (hasMeta()) {
      return false;
    }
    if (!s["items"]) {
      return false;
    }
    return isSwaggerPlaceholderSchema(s["items"] as Record<string, unknown>);
  }

  if (s["$ref"]) {
    return false;
  }

  return Object.keys(s).length === 0;
}

function normalizeFieldType(type: string): ModelingFieldType {
  const lower = type.toLowerCase();
  if (MODELING_FIELD_TYPES.includes(lower as ModelingFieldType)) {
    return lower as ModelingFieldType;
  }
  return "string";
}

function readString(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function stringifyExample(value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function tryParseExample(value: string): unknown {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  return undefined;
}
