import { renameModelingModelSchemaRefs } from './modeling-schema-ref';
import { loadSpecSnapshotsFromYaml } from './snapshots';

import { describe, expect, it } from 'vitest';

import {
  modelingEndpointSchemaFromOpenApiSchema,
  buildOpenApiSchemaFromModelingEndpointDoc,
} from './modeling-endpoint-schema';
import { parseModelingRequestBodiesFromOpenApiYaml } from './modeling-request-bodies';
import { createEmptyModelingField } from './modeling-form';
import { buildSchemaFromModel } from './modeling-schema-build';
import { tryParseModelFromSchema } from './modeling-schema-parse';

const UNSUPPORTED = [
  true,
  false,
  { type: ['string', 'null'] },
  { properties: { code: { type: 'string' } } },
  { type: 'string', default: null, example: null, const: 'SEPA', 'x-owner': 'Payments' },
  { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 10 },
  { type: 'object', additionalProperties: false, unevaluatedProperties: false },
  {
    type: 'object',
    properties: { id: { type: 'string' } },
    allOf: [{ required: ['id'] }],
    anyOf: [{ const: 1 }],
  },
];

describe('Modeling integrity', () => {
  it.each(UNSUPPORTED)(
    'preserves untouched schema %j through sibling lifecycle changes',
    (untouched) => {
      const source = {
        type: 'object',
        properties: { label: { type: 'string' }, untouched },
        'x-owner': 'Payments',
      };
      const model = tryParseModelFromSchema('Envelope', source);
      if (!model?.fields[0]) throw new Error('Missing fixture projection');
      expect(buildSchemaFromModel(model)).toEqual(source);
      model.fields[0].description = 'Changed label';
      expect(buildSchemaFromModel(model)).toEqual({
        ...source,
        properties: {
          ...source.properties,
          label: { type: 'string', description: 'Changed label' },
        },
      });
      model.fields.push({ ...createEmptyModelingField(), name: 'added' });
      model.fields[0].name = 'renamed';
      model.fields = model.fields.filter((field) => field.name !== 'added');
      const rebuilt = buildSchemaFromModel(model);
      expect(rebuilt['properties']).toEqual({
        renamed: { type: 'string', description: 'Changed label' },
        untouched,
      });
    },
  );

  it('marks booleans and unions opaque and never silently changes their contents', () => {
    const model = tryParseModelFromSchema('Envelope', {
      type: 'object',
      properties: { union: { type: ['string', 'null'] }, denied: false },
    });
    if (!model) throw new Error('Missing fixture projection');
    expect(model.fields.every((field) => field.unsupported)).toBe(true);
    for (const field of model.fields) field.type = 'number';
    expect(buildSchemaFromModel(model)['properties']).toEqual({
      union: { type: ['string', 'null'] },
      denied: false,
    });
    expect(JSON.stringify(model)).not.toContain('projection');
  });
});

it('retains unrepresented required names when editing the required flag of a supported sibling', () => {
  const model = tryParseModelFromSchema('Envelope', {
    type: 'object',
    properties: { label: { type: 'string' } },
    required: ['conditionalName'],
  });
  if (!model?.fields[0]) throw new Error('Missing projection');
  model.fields[0].required = true;
  expect(buildSchemaFromModel(model)['required']).toEqual(['conditionalName', 'label']);
});

it('keeps inline schema provenance and boolean bodies opaque across persisted studio hydration', () => {
  const schema = {
    properties: { label: { type: 'string' }, denied: false },
    additionalProperties: false,
  };
  const doc = modelingEndpointSchemaFromOpenApiSchema(schema);
  if (!doc?.fields[0]) throw new Error('Missing inline projection');
  doc.fields[0].description = 'Changed inline label';
  expect(buildOpenApiSchemaFromModelingEndpointDoc(doc)).toEqual({
    ...schema,
    properties: {
      ...schema.properties,
      label: { type: 'string', description: 'Changed inline label' },
    },
  });
  const opaque = modelingEndpointSchemaFromOpenApiSchema(false);
  expect(opaque?.unsupported).toBe(true);
  expect(buildOpenApiSchemaFromModelingEndpointDoc(opaque)).toBe(false);
  const scalar = modelingEndpointSchemaFromOpenApiSchema({ type: 'string', const: 'SEPA' });
  expect(scalar?.unsupported).toBe(true);
  expect(buildOpenApiSchemaFromModelingEndpointDoc(scalar)).toEqual({
    type: 'string',
    const: 'SEPA',
  });
  const persisted =
    'openapi: 3.1.0\ninfo: { title: Inline API, version: 1.0.0 }\npaths:\n  /customers:\n    post:\n      requestBody:\n        content:\n          application/json:\n            schema: false\n      responses:\n        "200": { description: OK }\nx-apiora-modeling-request-bodies:\n  schemas:\n    POST:/customers:\n      sourceMode: inline\n      type: object\n      fields: []\n';
  const rehydrated = parseModelingRequestBodiesFromOpenApiYaml(persisted);
  expect(rehydrated.schemas['POST:/customers']?.unsupported).toBe(true);
});

it('keeps YAML core date-like annotation strings unchanged through the native projection', () => {
  const snapshot = loadSpecSnapshotsFromYaml(
    'openapi: 3.1.0\ninfo: { title: Date API, version: 1.0.0 }\npaths: {}\ncomponents:\n  schemas:\n    Envelope:\n      type: object\n      x-retention-date: 2026-01-02\n      properties: { label: { type: string } }\n',
  );
  const schema = (snapshot.specExtras.components['schemas'] as Record<string, unknown>)['Envelope'];
  const model = tryParseModelFromSchema('Envelope', schema);
  if (!model?.fields[0]) throw new Error('Missing projection');
  model.fields[0].description = 'Changed label';
  expect(buildSchemaFromModel(model)['x-retention-date']).toBe('2026-01-02');
});

it('preserves valid property names that also exist on JavaScript prototypes', () => {
  const source = { type: 'object', properties: { label: { type: 'string' } } };
  const model = tryParseModelFromSchema('Envelope', source);
  if (!model) throw new Error('Missing projection');
  model.fields.push({ ...createEmptyModelingField(), name: '__proto__' });
  const properties = buildSchemaFromModel(model)['properties'] as Record<string, unknown>;
  expect(Object.hasOwn(properties, '__proto__')).toBe(true);
  expect(properties['__proto__']).toEqual({ type: 'string' });
});

it('rebases opaque reference provenance after rename so a later sibling edit cannot restore the old target', () => {
  const source = {
    type: 'object',
    properties: {
      self: { $ref: '#/components/schemas/Customer/properties/id' },
      label: { type: 'string' },
    },
    if: { $ref: '#/components/schemas/Customer' },
    example: { $ref: '#/components/schemas/Customer' },
    customKeyword: { $ref: '#/components/schemas/Customer' },
  };
  const parsed = tryParseModelFromSchema('Customer', source);
  if (!parsed) throw new Error('Missing projection');
  const model = renameModelingModelSchemaRefs(parsed, 'Customer', 'Account');
  const label = model.fields.find((field) => field.name === 'label');
  if (!label) throw new Error('Missing label');
  label.description = 'Changed after rename';
  const rebuilt = buildSchemaFromModel(model);
  expect(rebuilt['if']).toEqual({ $ref: '#/components/schemas/Account' });
  expect(rebuilt['example']).toEqual(source.example);
  expect(rebuilt['customKeyword']).toEqual(source.customKeyword);
  expect(rebuilt['properties']).toEqual({
    self: { $ref: '#/components/schemas/Account/properties/id' },
    label: { type: 'string', description: 'Changed after rename' },
  });
});
