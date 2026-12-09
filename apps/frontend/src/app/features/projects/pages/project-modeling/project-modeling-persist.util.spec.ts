import { describe, expect, it } from 'vitest';

import { extractNativeModelingSchemas } from './project-modeling-persist.util';

describe('native Modeling schema hydration', () => {
  const projected = { schemas: { Product: { $ref: '#/components/schemas/Product' } } };

  it('keeps Swagger definitions and references independent of the preview projection', () => {
    const source = `swagger: '2.0'
definitions:
  Product:
    type: array
    x-owner: Payments
    items: { $ref: '#/definitions/Customer' }
`;
    expect(extractNativeModelingSchemas(source, projected, '2.0')).toEqual({
      Product: { type: 'array', 'x-owner': 'Payments', items: { $ref: '#/definitions/Customer' } },
    });
  });

  it('does not manufacture Swagger definitions from the preview when native schemas are absent', () => {
    expect(extractNativeModelingSchemas("swagger: '2.0'", projected, '2.0')).toEqual({});
  });

  it.each(['3.0.3', '3.1.0'])(
    'reuses the existing OAS %s component schemas without parsing',
    (version) => {
      expect(extractNativeModelingSchemas('not parsed', projected, version)).toBe(
        projected.schemas,
      );
    },
  );
});
