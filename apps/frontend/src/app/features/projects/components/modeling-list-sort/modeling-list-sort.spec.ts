import { describe, expect, it } from 'vitest';

import {
  compareModelingListLabels,
  isModelingListReorderLocked,
  isModelingListSortMode,
  nextModelingListSortMode,
  sortModelingListItems,
} from './modeling-list-sort';

describe('modeling-list-sort', () => {
  it('keeps document order and the same array reference', () => {
    const items = [{ name: 'zeta' }, { name: 'alpha' }, { name: 'Beta' }];
    const sorted = sortModelingListItems(items, (item) => item.name, 'document');
    expect(sorted).toBe(items);
    expect(sorted.map((item) => item.name)).toEqual(['zeta', 'alpha', 'Beta']);
  });

  it('sorts A–Z case-insensitively without mutating the source', () => {
    const items = [{ name: 'zeta' }, { name: 'alpha' }, { name: 'Beta' }];
    const snapshot = items.map((item) => item.name);
    const sorted = sortModelingListItems(items, (item) => item.name, 'asc');
    expect(sorted.map((item) => item.name)).toEqual(['alpha', 'Beta', 'zeta']);
    expect(items.map((item) => item.name)).toEqual(snapshot);
  });

  it('sorts Z–A case-insensitively', () => {
    const items = [{ name: 'alpha' }, { name: 'Beta' }, { name: 'zeta' }];
    const sorted = sortModelingListItems(items, (item) => item.name, 'desc');
    expect(sorted.map((item) => item.name)).toEqual(['zeta', 'Beta', 'alpha']);
  });

  it('keeps equal labels stable by original index', () => {
    const items = [
      { id: 'first', name: 'Same' },
      { id: 'second', name: 'same' },
      { id: 'third', name: 'SAME' },
    ];
    expect(sortModelingListItems(items, (item) => item.name, 'asc').map((item) => item.id)).toEqual(
      ['first', 'second', 'third'],
    );
  });

  it('compares labels with numeric awareness', () => {
    expect(compareModelingListLabels('item2', 'item10')).toBeLessThan(0);
    expect(compareModelingListLabels('Alpha', 'alpha')).toBe(0);
  });

  it('locks reorder while alphabetical sorting or searching', () => {
    expect(isModelingListReorderLocked('document')).toBe(false);
    expect(isModelingListReorderLocked('asc')).toBe(true);
    expect(isModelingListReorderLocked('desc')).toBe(true);
    expect(isModelingListReorderLocked('document', '  pay  ')).toBe(true);
    expect(isModelingListReorderLocked('document', '   ')).toBe(false);
  });

  it('validates sort mode values', () => {
    expect(isModelingListSortMode('document')).toBe(true);
    expect(isModelingListSortMode('asc')).toBe(true);
    expect(isModelingListSortMode('desc')).toBe(true);
    expect(isModelingListSortMode('name')).toBe(false);
    expect(isModelingListSortMode(null)).toBe(false);
  });

  it('cycles sort modes in order', () => {
    expect(nextModelingListSortMode('document')).toBe('asc');
    expect(nextModelingListSortMode('asc')).toBe('desc');
    expect(nextModelingListSortMode('desc')).toBe('document');
  });
});
