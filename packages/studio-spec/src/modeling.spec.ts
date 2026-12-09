import { describe, expect, it } from 'vitest';

import {
  buildSchemaFromModel,
  buildSchemasFromModels,
  createEmptyModelingField,
  createEmptySchemaEntryField,
  createModelingFieldId,
  createNewModelingModel,
  fieldTypeAllowsChildren,
  fieldTypeTreeLabel,
  normalizeModelingField,
  partitionSchemasForModeling,
  tryParseModelFromSchema,
} from './modeling';

describe('openapi-spec-modeling.util', () => {
  it('parses a simple object schema into a model', () => {
    const model = tryParseModelFromSchema('User', {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', format: 'uuid' },
        email: { type: 'string', format: 'email' },
      },
    });

    expect(model?.name).toBe('User');
    expect(model?.fields).toHaveLength(2);
    expect(model?.fields[0]).toMatchObject({ name: 'id', required: true });
  });

  it('keeps non-editable schemas as passthrough', () => {
    const { models, passthroughSchemas } = partitionSchemasForModeling({
      User: {
        type: 'object',
        properties: { id: { type: 'string' } },
      },
      ScopedSchema: { $id: 'https://schemas.example.test/customer', type: 'object' },
    });

    expect(models).toHaveLength(1);
    expect(models[0]?.name).toBe('User');
    expect(passthroughSchemas['ScopedSchema']).toEqual({
      $id: 'https://schemas.example.test/customer',
      type: 'object',
    });
  });

  it('keeps empty object properties editable without losing annotations or weakening opaque-schema protection', () => {
    const empty = {
      type: 'object',
      properties: {},
      description: 'Empty extensible model',
      additionalProperties: false,
      'x-owner': 'Payments',
    };
    const { models, passthroughSchemas } = partitionSchemasForModeling({
      Empty: empty,
      Flag: false,
      Scalar: { type: 'string' },
      Nullable: { type: ['object', 'null'] },
      Reference: { $ref: '#/components/schemas/Empty' },
      Identified: { type: 'object', $id: 'https://schemas.example.test/customer' },
    });
    expect(models.map((model) => model.name)).toEqual(['Empty', 'Scalar', 'Reference']);
    expect(Object.keys(passthroughSchemas)).toEqual(['Flag', 'Nullable', 'Identified']);
    expect(buildSchemasFromModels(models, passthroughSchemas)).toEqual({
      Empty: empty,
      Flag: false,
      Scalar: { type: 'string' },
      Nullable: { type: ['object', 'null'] },
      Reference: { $ref: '#/components/schemas/Empty' },
      Identified: { type: 'object', $id: 'https://schemas.example.test/customer' },
    });
  });

  it('builds schemas from models', () => {
    const model = createNewModelingModel('User');
    model.fields.push(
      {
        ...createEmptyModelingField(),
        name: 'id',
        type: 'string',
        required: true,
        format: 'uuid',
      },
      {
        ...createEmptyModelingField(),
        name: 'email',
        type: 'string',
        format: 'email',
      },
    );

    const schemas = buildSchemasFromModels([model]);

    expect(schemas['User']).toMatchObject({
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        email: { type: 'string', format: 'email' },
      },
    });
  });

  it('preserves schema title description and xml through Modeling round-trip', () => {
    const source = {
      title: 'Pet Order',
      description: 'An order for a pets from the pet store',
      type: 'object',
      properties: {
        id: { type: 'integer', format: 'int64' },
        status: { type: 'string' },
      },
      xml: { name: 'Order' },
    };

    const model = tryParseModelFromSchema('Order', source);
    expect(model?.name).toBe('Order');
    expect(model?.schemaExtras).toEqual({
      title: 'Pet Order',
      description: 'An order for a pets from the pet store',
      xml: { name: 'Order' },
    });

    const rebuilt = buildSchemaFromModel(model!);
    expect(rebuilt['title']).toBe('Pet Order');
    expect(rebuilt['description']).toBe('An order for a pets from the pet store');
    expect(rebuilt['xml']).toEqual({ name: 'Order' });
    expect(rebuilt['type']).toBe('object');
    expect(rebuilt['properties']).toMatchObject({
      id: { type: 'integer', format: 'int64' },
      status: { type: 'string' },
    });
  });

  it('preserves property-level xml and array constraints through Modeling round-trip', () => {
    const model = tryParseModelFromSchema('Pet', {
      type: 'object',
      properties: {
        photoUrls: {
          type: 'array',
          xml: { name: 'photoUrl', wrapped: true },
          minItems: 1,
          items: { type: 'string' },
        },
      },
    });

    expect(model?.fields[0]?.fieldExtras).toEqual({
      xml: { name: 'photoUrl', wrapped: true },
      minItems: 1,
    });

    const rebuilt = buildSchemaFromModel(model!);
    expect(rebuilt['properties']).toMatchObject({
      photoUrls: {
        type: 'array',
        xml: { name: 'photoUrl', wrapped: true },
        minItems: 1,
        items: { type: 'string' },
      },
    });
  });

  it('preserves composition field description on rebuild', () => {
    const model = tryParseModelFromSchema('Wrapped', {
      type: 'object',
      properties: {
        payload: {
          description: 'Union payload',
          oneOf: [
            {
              type: 'object',
              properties: { a: { type: 'string' } },
            },
            {
              type: 'object',
              properties: { b: { type: 'integer' } },
            },
          ],
        },
      },
    });

    const rebuilt = buildSchemaFromModel(model!);
    expect(rebuilt['properties']).toMatchObject({
      payload: {
        description: 'Union payload',
        oneOf: [
          { type: 'object', properties: { a: { type: 'string' } } },
          { type: 'object', properties: { b: { type: 'integer' } } },
        ],
      },
    });
  });

  it('parses model-level allOf entries as object schema slots', () => {
    const model = tryParseModelFromSchema('Merged', {
      allOf: [
        {
          type: 'object',
          properties: { id: { type: 'string' } },
        },
      ],
    });

    expect(model?.type).toBe('allOf');
    expect(model?.fields[0]).toMatchObject({
      name: '',
      type: 'object',
      isSchema: true,
    });
  });

  it('exports allOf children added as schema entries', () => {
    const model = createNewModelingModel('Merged');
    model.type = 'allOf';
    const slot = createEmptySchemaEntryField();
    slot.children = [
      {
        ...createEmptyModelingField(),
        name: 'id',
        type: 'string',
      },
    ];
    model.fields = [slot];

    expect(buildSchemaFromModel(model)).toEqual({
      allOf: [
        {
          type: 'object',
          properties: {
            id: { type: 'string' },
          },
        },
      ],
    });
  });

  it('exports allOf slot as model $ref', () => {
    const model = createNewModelingModel('Merged');
    model.type = 'allOf';
    model.fields = [
      {
        ...createEmptySchemaEntryField(),
        type: 'model',
        schemaRef: '#/components/schemas/AddressFR',
      },
    ];

    expect(buildSchemaFromModel(model)).toEqual({
      allOf: [{ $ref: '#/components/schemas/AddressFR' }],
    });
  });

  it('round-trips integer constraints through parse and build', () => {
    const model = tryParseModelFromSchema('Counter', {
      type: 'object',
      properties: {
        count: {
          type: 'integer',
          format: 'int32',
          nullable: true,
          deprecated: true,
          default: 0,
          example: 1,
          minimum: 0,
          maximum: 100,
          exclusiveMinimum: true,
          multipleOf: 2,
          enum: [0, 2, 4],
        },
      },
    });

    expect(model?.fields[0]).toMatchObject({
      type: 'integer',
      format: 'int32',
      nullable: true,
      deprecated: true,
      fieldDefault: '0',
      example: '1',
      minimum: '0',
      maximum: '100',
      exclusiveMinimum: true,
      multipleOf: '2',
      enumText: '0\n2\n4',
    });

    expect(buildSchemaFromModel(model!)).toEqual({
      type: 'object',
      properties: {
        count: {
          type: 'integer',
          format: 'int32',
          nullable: true,
          deprecated: true,
          default: 0,
          example: 1,
          minimum: 0,
          maximum: 100,
          exclusiveMinimum: true,
          multipleOf: 2,
          enum: [0, 2, 4],
        },
      },
    });
  });

  it('normalizes legacy fields missing schema constraint keys', () => {
    const legacyField = {
      id: createModelingFieldId(),
      name: 'id',
      type: 'string' as const,
      required: true,
      readOnly: false,
      description: '',
      format: 'uuid',
      example: '',
    };

    expect(() =>
      buildSchemaFromModel({
        ...createNewModelingModel('User'),
        fields: [legacyField as never],
      }),
    ).not.toThrow();

    expect(normalizeModelingField(legacyField as never)).toMatchObject({
      writeOnly: false,
      nullable: false,
      fieldDefault: '',
      enumText: '',
    });
  });

  it('parses array properties with an items child', () => {
    const model = tryParseModelFromSchema('Pet', {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          items: { $ref: '#/components/schemas/Tag' },
        },
        photoUrls: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    });

    const tags = model?.fields.find((field) => field.name === 'tags');
    const photos = model?.fields.find((field) => field.name === 'photoUrls');
    expect(tags?.type).toBe('array');
    expect(tags?.children).toHaveLength(1);
    expect(tags?.children?.[0]).toMatchObject({
      name: 'items',
      type: 'model',
      schemaRef: '#/components/schemas/Tag',
    });
    expect(fieldTypeTreeLabel(tags!)).toBe('array[Tag]');
    expect(fieldTypeTreeLabel(photos!)).toBe('array[string]');
    expect(fieldTypeAllowsChildren('array')).toBe(true);
  });

  it('appends format to tree labels when set', () => {
    expect(
      fieldTypeTreeLabel({
        ...createEmptyModelingField(),
        type: 'string',
        format: 'date',
      }),
    ).toBe('string<date>');
    expect(
      fieldTypeTreeLabel({
        ...createEmptyModelingField(),
        type: 'integer',
        format: 'int64',
      }),
    ).toBe('integer<int64>');
    expect(
      fieldTypeTreeLabel({
        ...createEmptyModelingField(),
        type: 'string',
        format: '',
      }),
    ).toBe('string');
    expect(
      fieldTypeTreeLabel({
        ...createEmptyModelingField(),
        type: 'array',
        children: [
          {
            ...createEmptyModelingField(),
            name: 'items',
            type: 'string',
            format: 'uuid',
          },
        ],
      }),
    ).toBe('array[string<uuid>]');
  });

  it('parses a root array schema of objects', () => {
    const model = tryParseModelFromSchema('PetList', {
      type: 'array',
      items: { $ref: '#/components/schemas/Pet' },
    });

    expect(model?.type).toBe('array');
    expect(model?.fields[0]).toMatchObject({
      name: 'items',
      type: 'model',
      schemaRef: '#/components/schemas/Pet',
    });
    expect(buildSchemaFromModel(model!)).toEqual({
      type: 'array',
      items: { $ref: '#/components/schemas/Pet' },
    });
  });

  it('round-trips an empty object model without inventing a placeholder field', () => {
    const created = createNewModelingModel('user');
    const schema = buildSchemaFromModel(created);
    expect(schema).toEqual({ type: 'object' });

    const parsed = tryParseModelFromSchema('user', schema);
    expect(parsed?.name).toBe('user');
    expect(parsed?.fields).toEqual([]);
  });
});
