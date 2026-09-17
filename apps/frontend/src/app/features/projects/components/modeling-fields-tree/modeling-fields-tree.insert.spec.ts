import { describe, expect, it } from 'vitest';

import { createEmptyModelingField, type ModelingField } from '@apiora/studio-spec';

import {
  canInsertModelingSibling,
  insertModelingSiblingAfter,
} from './modeling-fields-tree.insert';

function named(name: string, children: ModelingField[] = []): ModelingField {
  return { ...createEmptyModelingField(), name, children };
}

describe('insertModelingSiblingAfter', () => {
  it('inserts a root sibling after an intermediate field', () => {
    const a = named('id');
    const b = named('status');
    const extra = named('note');

    const result = insertModelingSiblingAfter([a, b], '0', extra);

    expect(result?.fields.map((field) => field.name)).toEqual(['id', 'note', 'status']);
    expect(result?.siblingFieldId).toBe('1');
  });

  it('inserts a nested sibling after an intermediate child', () => {
    const extra = named('city');
    const parent = named('address', [named('street'), named('zip')]);

    const result = insertModelingSiblingAfter([parent], '0-child-0', extra);

    expect(result?.fields[0]?.children?.map((field) => field.name)).toEqual([
      'street',
      'city',
      'zip',
    ]);
    expect(result?.siblingFieldId).toBe('0-child-1');
  });

  it('still appends when Enter is pressed on the last field', () => {
    const extra = named('note');

    const result = insertModelingSiblingAfter([named('id'), named('status')], '1', extra);

    expect(result?.fields.map((field) => field.name)).toEqual(['id', 'status', 'note']);
    expect(result?.siblingFieldId).toBe('2');
  });
});

describe('canInsertModelingSibling', () => {
  it('allows object properties and blocks extra array items', () => {
    const fields = [named('id'), named('status')];

    expect(canInsertModelingSibling(fields, '0', 'object')).toBe(true);
    expect(canInsertModelingSibling(fields, '0', 'array')).toBe(false);
    expect(canInsertModelingSibling([named('items')], '0', 'array')).toBe(false);
  });

  it('blocks extra siblings under an array parent', () => {
    const parent: ModelingField = {
      ...named('tags', [named('items')]),
      type: 'array',
    };

    expect(canInsertModelingSibling([parent], '0-child-0', 'object')).toBe(false);
  });
});
