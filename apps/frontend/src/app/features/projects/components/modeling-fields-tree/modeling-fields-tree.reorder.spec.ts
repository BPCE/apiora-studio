import { createEmptyModelingField } from '@apiora/studio-spec';
import type { ModelingField } from '@apiora/studio-spec';

import { resolveModelingFieldOrder } from './modeling-fields-tree.reorder';

const STREET = { ...createEmptyModelingField(), name: 'street' };
const CITY = { ...createEmptyModelingField(), name: 'city' };
const ADDRESS: ModelingField = {
  ...createEmptyModelingField(),
  name: 'addresses',
  type: 'array',
  children: [
    { ...createEmptyModelingField(), name: 'items', type: 'object', children: [STREET, CITY] },
  ],
};

describe('resolveModelingFieldOrder', () => {
  it('resolves recursive array-object paths without losing field identity', () => {
    const item = ADDRESS.children?.[0];
    if (!item) throw new Error('Array item is missing');
    const result = resolveModelingFieldOrder([ADDRESS], 'object', {
      parentId: item.id,
      from: CITY.id,
      to: STREET.id,
    });
    expect(result?.path).toEqual(['properties', 'addresses', 'items', 'properties']);
    expect(result?.fields[0]?.children?.[0]?.children?.[0]).toBe(CITY);
  });

  it('rejects attempts to move fields across parents or reorder the single array item', () => {
    expect(
      resolveModelingFieldOrder([ADDRESS, STREET], 'object', {
        parentId: ADDRESS.id,
        from: CITY.id,
        to: STREET.id,
      }),
    ).toBeNull();
    expect(
      resolveModelingFieldOrder([ADDRESS], 'array', {
        parentId: null,
        from: ADDRESS.id,
        to: STREET.id,
      }),
    ).toBeNull();
  });
});
