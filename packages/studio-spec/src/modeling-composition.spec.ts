import { describe, expect, it } from 'vitest';

import { buildSchemaFromModel, fieldTypeTreeLabel, tryParseModelFromSchema } from './modeling';

const PAYMENT_SCHEMA = {
  description: 'Payment choices',
  'x-business-domain': 'payments',
  allOf: [
    { $ref: '#/components/schemas/BasePayment', description: 'Shared metadata', 'x-ref': true },
    {
      oneOf: [
        { $ref: '#/components/schemas/CardPayment' },
        { $ref: '#/components/schemas/BankTransfer' },
        {
          anyOf: [
            { type: 'string', pattern: '^SEPA' },
            { type: 'array', items: { type: 'number', minimum: 0 } },
          ],
        },
      ],
    },
  ],
};

describe('anonymous composition schemas', () => {
  it('round-trips nested references, compositions, primitives and arrays without invented properties', () => {
    const model = tryParseModelFromSchema('Payment', PAYMENT_SCHEMA);
    expect(model).not.toBeNull();
    if (!model) return;
    expect(model.fields[1]).toMatchObject({ name: '', type: 'oneOf', isSchema: true });
    expect(buildSchemaFromModel(model)).toEqual(PAYMENT_SCHEMA);
  });

  it('edits and removes anonymous members independently', () => {
    const model = tryParseModelFromSchema('Payment', PAYMENT_SCHEMA);
    if (!model) throw new Error('Payment schema was not parsed');
    const choice = model.fields[1];
    if (!choice) throw new Error('Payment choices are missing');
    choice.children = choice.children?.slice(0, 1);
    expect(buildSchemaFromModel(model)).toEqual({
      ...PAYMENT_SCHEMA,
      allOf: [PAYMENT_SCHEMA.allOf[0], { oneOf: [{ $ref: '#/components/schemas/CardPayment' }] }],
    });
  });

  it('keeps circular model references as leaves instead of traversing them', () => {
    const schema = {
      type: 'object',
      properties: { parent: { $ref: '#/components/schemas/Customer' } },
    };
    const model = tryParseModelFromSchema('Customer', schema);
    if (!model) throw new Error('Customer schema was not parsed');
    expect(model.fields[0]?.children).toBeUndefined();
    expect(buildSchemaFromModel(model)).toEqual(schema);
  });

  it.each([
    [{ type: 'array', items: { type: 'string' } }, 'array[string]'],
    [{ type: 'array', items: { $ref: '#/components/schemas/Customer' } }, 'array[Customer]'],
    [
      { type: 'array', items: { type: 'array', items: { type: 'number' } } },
      'array[array[number]]',
    ],
    [
      { type: 'array', items: { type: 'object', properties: { city: { type: 'string' } } } },
      'array[object]',
    ],
    [{ type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'number' }] } }, 'array[oneOf]'],
  ])('renders bracket labels and preserves items for %j', (schema, expected) => {
    const model = tryParseModelFromSchema('Envelope', {
      type: 'object',
      properties: { data: schema },
    });
    if (!model?.fields[0]) throw new Error('Envelope data was not parsed');
    expect(fieldTypeTreeLabel(model.fields[0])).toBe(expected);
    expect(buildSchemaFromModel(model)).toEqual({ type: 'object', properties: { data: schema } });
  });
});

it('preserves sibling keywords and object metadata beside a composition', () => {
  const schema = {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id'],
    allOf: [
      {
        type: 'object',
        properties: {
          nested: {
            type: 'object',
            properties: { flag: { type: 'boolean' } },
            oneOf: [{ type: 'object' }],
            anyOf: [{ type: 'object' }],
          },
        },
      },
    ],
    oneOf: [{ type: 'object' }],
  };
  const model = tryParseModelFromSchema('Envelope', schema);
  if (!model) throw new Error('Envelope was not parsed');
  expect(buildSchemaFromModel(model)).toEqual(schema);
});
