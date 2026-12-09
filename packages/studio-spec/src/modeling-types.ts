import { MODELING_SCHEMA_SOURCE, type ModelingSchemaSource } from './modeling-schema-source';

export const MODELING_FIELD_TYPES = [
  'string',
  'integer',
  'number',
  'boolean',
  'object',
  'array',
  'model',
  'allOf',
  'oneOf',
  'anyOf',
] as const;

export const MODELING_MODEL_TYPES = MODELING_FIELD_TYPES;

export type ModelingFieldType = (typeof MODELING_FIELD_TYPES)[number];
export type ModelingModelType = (typeof MODELING_MODEL_TYPES)[number];

export interface ModelingField {
  [MODELING_SCHEMA_SOURCE]?: ModelingSchemaSource;
  /** Opaque schema: only the Code Editor may change its contents. */
  unsupported?: boolean;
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
  /** Anonymous composition member or reusable scalar/reference root; never an object property. */
  isSchema?: boolean;
  /**
   * Property-level keys the form does not edit (title, xml, x-*, minItems, …).
   * Kept so Swagger / export stay aligned with the imported contract.
   */
  fieldExtras?: Record<string, unknown>;
}

export interface ModelingModel {
  [MODELING_SCHEMA_SOURCE]?: ModelingSchemaSource;
  id: string;
  name: string;
  type: ModelingModelType;
  shared: boolean;
  /** Object properties/composition members, array items, or one anonymous root scalar/reference slot. */
  fields: ModelingField[];
  exemple: string;
  /**
   * Top-level schema keys outside the field tree (title, xml, x-*, …).
   * `description` is edited in the model header and kept here for YAML round-trip.
   */
  schemaExtras?: Record<string, unknown>;
}

export interface ModelingSchemasPartition {
  models: ModelingModel[];
  passthroughSchemas: Record<string, unknown>;
}
