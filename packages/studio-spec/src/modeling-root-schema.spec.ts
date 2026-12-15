import { describe, expect, it } from 'vitest';

import {
  buildSchemaFromModel,
  buildSchemasFromModels,
  partitionSchemasForModeling,
  updateModelingRootSchema,
} from './modeling';

import { renameModelingModelSchemaRefs } from './modeling-schema-ref';
import { mutateModelingYaml } from './modeling-yaml-edit';
import { ModelingYamlDocument } from './modeling-yaml-document';

const EMAIL = {
  description: 'User email address',
  type: 'string',
  format: 'test',
  example: 'john.smith@example.com',
};
const USER = {
  type: 'object',
  properties: { username: { type: 'string' }, email: { $ref: '#/components/schemas/Email' } },
};

describe('reusable root schema compatibility', () => {
  it('represents the exact OpenAPI 3.0.2 Email reproduction without changing User.email', () => {
    const result = partitionSchemasForModeling({ Email: EMAIL, User: USER });
    expect(result.passthroughSchemas).toEqual({});
    const email = result.models.find((model) => model.name === 'Email');
    if (!email) throw new Error('Email is missing from Models');
    expect(email.type).toBe('string');
    expect(buildSchemaFromModel(email)).toEqual(EMAIL);
    const user = result.models.find((model) => model.name === 'User');
    if (!user) throw new Error('User is missing from Models');
    expect(buildSchemaFromModel(user)).toEqual(USER);
  });

  it.each(['string', 'integer', 'number', 'boolean'] as const)(
    'represents a root %s with no format, a standard format and an arbitrary format',
    (type) => {
      const standard = { string: 'email', integer: 'int64', number: 'double', boolean: undefined }[
        type
      ];
      for (const format of new Set([undefined, standard, 'Vendor:Custom-1'])) {
        const schema = {
          type,
          ...(format === undefined ? {} : { format }),
          'x-owner': 'Customers',
        };
        const result = partitionSchemasForModeling({ Value: schema });
        expect(result.passthroughSchemas).toEqual({});
        const model = result.models[0];
        if (!model) throw new Error('Value is missing from Models');
        expect(buildSchemaFromModel(model)).toEqual(schema);
      }
    },
  );
});

it('edits custom formats exactly while retaining enum, metadata, comments and references', () => {
  const schema = {
    ...EMAIL,
    enum: ['a@example.test', 'b@example.test'],
    default: 'a@example.test',
    'x-classification': { owner: 'Customers' },
  };
  const partition = partitionSchemasForModeling({
    Email: schema,
    User: USER,
    EmailAlias: { $ref: '#/components/schemas/Email', description: 'Reusable email alias' },
  });
  const model = partition.models.find((candidate) => candidate.name === 'Email');
  if (!model || !model.fields[0]) throw new Error('Email root slot missing');
  const updated = updateModelingRootSchema(model, {
    ...model.fields[0],
    format: ' Custom:Email-v2 ',
  });
  if (!updated) throw new Error('Root update rejected');
  expect(updated.id).toBe(model.id);
  expect(updated.fields[0]?.id).toBe(model.fields[0].id);
  expect(buildSchemaFromModel(updated)).toEqual({ ...schema, format: ' Custom:Email-v2 ' });
  const catalog = buildSchemasFromModels(
    partition.models.map((candidate) => (candidate.id === model.id ? updated : candidate)),
    partition.passthroughSchemas,
  );
  expect(catalog['User']).toEqual(USER);
  expect(catalog['EmailAlias']).toEqual({
    $ref: '#/components/schemas/Email',
    description: 'Reusable email alias',
  });
});

it('keeps primitive enums typed and preserves array roots and genuinely opaque cases', () => {
  for (const [type, values] of [
    ['string', ['draft', 'sent']],
    ['integer', [0, 1]],
    ['number', [0.5, 1.5]],
    ['boolean', [true, false]],
  ] as const) {
    const schema = { type, enum: [...values], example: values[0], format: 'vendor-code' };
    const model = partitionSchemasForModeling({ Value: schema }).models[0];
    if (!model || !model.fields[0]) throw new Error('Primitive enum missing');
    const updated = updateModelingRootSchema(model, {
      ...model.fields[0],
      description: 'Changed description',
    });
    if (!updated) throw new Error('Enum update rejected');
    expect(buildSchemaFromModel(updated)).toEqual({
      ...schema,
      description: 'Changed description',
    });
  }
  const schemas = {
    Emails: { type: 'array', items: { $ref: '#/components/schemas/Email' }, minItems: 1 },
    Flag: false,
    Union: { type: ['string', 'null'] },
    Scoped: { type: 'string', $id: 'https://schemas.example.test/email' },
    NumericBoundary: { type: 'number', exclusiveMinimum: 0 },
  };
  const result = partitionSchemasForModeling(schemas);
  expect(result.models.map((model) => model.name)).toEqual(['Emails']);
  expect(Object.keys(result.passthroughSchemas)).toEqual([
    'Flag',
    'Union',
    'Scoped',
    'NumericBoundary',
  ]);
  expect(buildSchemasFromModels(result.models, result.passthroughSchemas)).toEqual(schemas);
});

it('updates references in reusable primitive aliases on rename, including native YAML nodes', () => {
  const source = `openapi: 3.0.2
info: { title: Modeling reproduction, version: 1.0.0 }
paths: {}
components:
  schemas:
    Email: # Keep Email comment
      type: string
      format: test
      x-owner: Customers
    EmailAlias:
      $ref: '#/components/schemas/Email'
    User:
      type: object
      properties:
        email: { $ref: '#/components/schemas/Email' }
`;
  const snapshot = ModelingYamlDocument.parse(source);
  const native = snapshot.fork().toJS();
  const entry = { exportYaml: source, persistedYaml: source };
  const partition = partitionSchemasForModeling(native.components.schemas);
  const renamed = partition.models.map((model) => ({
    ...renameModelingModelSchemaRefs(model, 'Email', 'ContactEmail'),
    name: model.name === 'Email' ? 'ContactEmail' : model.name,
  }));
  const next = {
    ...native,
    components: {
      ...native.components,
      schemas: buildSchemasFromModels(renamed, partition.passthroughSchemas),
    },
  };
  const result = mutateModelingYaml(
    entry,
    next,
    '',
    { kind: 'model', rename: { from: 'Email', to: 'ContactEmail' } },
    undefined,
    snapshot,
  );
  if (!result) throw new Error('Rename rejected');
  expect(result.persistedYaml).toContain('# Keep Email comment');
  expect(Object.keys(result.doc.components?.['schemas'] ?? {})).toEqual([
    'ContactEmail',
    'EmailAlias',
    'User',
  ]);
  expect(result.doc).toEqual(next);
  expect(result.exportYaml).toContain('#/components/schemas/ContactEmail');
  expect(result.exportYaml).not.toContain('#/components/schemas/Email');
});

it('keeps an explicitly empty object root representable without changing its metadata', () => {
  const schema = {
    type: 'object',
    properties: {},
    description: 'Empty extensible model',
    additionalProperties: false,
    'x-owner': 'Customers',
  };
  const result = partitionSchemasForModeling({ Empty: schema });
  expect(result.passthroughSchemas).toEqual({});
  const model = result.models[0];
  if (!model) throw new Error('Empty model is missing');
  expect(model.type).toBe('object');
  expect(buildSchemaFromModel(model)).toEqual(schema);
});
