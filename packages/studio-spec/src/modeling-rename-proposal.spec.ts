import { expect, it } from 'vitest';
import type { OpenApiDocument } from './info';
import { prepareModelingRenameProposal } from './modeling-rename-proposal';

it('renames references in frozen proposals while retaining opaque values and untouched branches', () => {
  const reference = Object.freeze({ $ref: '#/components/schemas/Customer' });
  const composition = Object.freeze([reference]);
  const annotation = Object.freeze({ $ref: '#/components/schemas/Customer' });
  const opaque = new Set(['Customer']);
  const consumer = Object.freeze({ allOf: composition, example: annotation });
  const unchanged = Object.freeze({ type: 'string' });
  const source: OpenApiDocument = Object.freeze({
    openapi: '3.1.0',
    info: Object.freeze({ title: 'Customer API', version: '1.0.0' }),
    paths: Object.freeze({}),
    components: Object.freeze({
      schemas: Object.freeze({ Consumer: consumer, Untouched: unchanged }),
    }),
    'x-opaque': opaque,
  });

  const result = prepareModelingRenameProposal(source, 'Customer', 'Account/$&');
  expect(result).toEqual({
    ...source,
    components: {
      schemas: {
        Consumer: { allOf: [{ $ref: '#/components/schemas/Account~1$&' }], example: annotation },
        Untouched: unchanged,
      },
    },
  });
  expect(reference.$ref).toBe('#/components/schemas/Customer');
  expect(result.info).toBe(source.info);
  expect(result['x-opaque']).toBe(opaque);
  const schemas = result.components?.['schemas'];
  expect(schemas).toMatchObject({ Untouched: unchanged });
  expect(source.components?.['schemas']).toEqual({ Consumer: consumer, Untouched: unchanged });
});
