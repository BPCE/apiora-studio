import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { reorderModelingDocument, reorderModelingYaml } from './modeling-yaml-order';

const SOURCE = `openapi: 3.1.0
info: { title: Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer:
      type: object
      description: Keep me
      x-domain: crm
      properties:
        # Customer identifier
        id: { type: string, format: uuid }
        name: { type: string, minLength: 1, example: Alice } # Public name
      required: [id]
    Payment:
      allOf:
        - $ref: '#/components/schemas/Customer'
        - oneOf:
            - { type: number, minimum: 0 }
            - { type: string, pattern: '^SEPA' }
`;

describe('reorderModelingYaml', () => {
  it('moves model nodes while preserving semantics, metadata and comments', () => {
    const result = reorderModelingYaml(SOURCE, ['components', 'schemas'], 'Payment', 'Customer');
    expect(result).not.toBeNull();
    expect(parse(result?.yaml ?? '')).toEqual(parse(SOURCE));
    expect(Object.keys(parse(result?.yaml ?? '').components.schemas)).toEqual([
      'Payment',
      'Customer',
    ]);
    expect(result?.yaml).toContain('# Customer identifier');
    expect(result?.yaml).toContain('# Public name');
  });

  it('reorders properties and composition sequences without dropping their contents', () => {
    const properties = reorderModelingYaml(
      SOURCE,
      ['components', 'schemas', 'Customer', 'properties'],
      'name',
      'id',
    );
    expect(
      Object.keys(parse(properties?.yaml ?? '').components.schemas.Customer.properties),
    ).toEqual(['name', 'id']);
    const composed = reorderModelingYaml(
      SOURCE,
      ['components', 'schemas', 'Payment', 'allOf'],
      1,
      0,
    );
    const original = parse(SOURCE).components.schemas.Payment.allOf;
    expect(parse(composed?.yaml ?? '').components.schemas.Payment.allOf).toEqual([
      original[1],
      original[0],
    ]);
  });

  it('does no work for an unchanged index and rejects missing parents or foreign children', () => {
    expect(reorderModelingYaml('invalid: [', [], 'id', 'id')).toBeNull();
    expect(reorderModelingYaml(SOURCE, ['components', 'missing'], 'id', 'name')).toBeNull();
    expect(reorderModelingYaml(SOURCE, ['components', 'schemas'], 'id', 'Customer')).toBeNull();
  });

  it('preserves valid anchors and rejects a move that puts an alias before its anchor', () => {
    const yaml =
      'schemas:\n  Address: &address {type: object}\n  Home: *address\n  Work: *address\n';
    const valid = reorderModelingYaml(yaml, ['schemas'], 'Work', 'Home');
    expect(valid?.yaml).toContain('&address');
    expect(valid?.yaml).toContain('*address');
    expect(parse(valid?.yaml ?? '')).toEqual(parse(yaml));
    expect(reorderModelingYaml(yaml, ['schemas'], 'Home', 'Address')).toBeNull();
  });

  it('only copies the ancestors and the affected collection of the JS projection', () => {
    const schema = { properties: { id: { type: 'string' }, name: { type: 'string' } } };
    const paths = {};
    const document = { paths, schema };
    const reordered = reorderModelingDocument(document, ['schema', 'properties'], 'name', 'id');
    expect(reordered).toEqual(document);
    expect(reordered).toMatchObject({ paths });
    expect(Object.keys(schema.properties)).toEqual(['id', 'name']);
  });
});

it('reorders properties in nested arrays without touching sibling schemas', () => {
  const yaml =
    'schema:\n  type: array\n  items:\n    type: object\n    properties:\n      street: {type: string}\n      city: {type: string}\n';
  const result = reorderModelingYaml(yaml, ['schema', 'items', 'properties'], 'city', 'street');
  expect(Object.keys(parse(result?.yaml ?? '').schema.items.properties)).toEqual([
    'city',
    'street',
  ]);
  expect(parse(result?.yaml ?? '')).toEqual(parse(yaml));
});
