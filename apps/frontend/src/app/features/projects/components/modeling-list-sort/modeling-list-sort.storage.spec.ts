import { afterEach, describe, expect, it } from 'vitest';

import {
  applyModelingListSortMode,
  defaultModelingListSortModes,
  MODELING_LIST_SORT_STORAGE_KEY,
  readStoredModelingListSortModes,
  storeModelingListSortModes,
} from './modeling-list-sort.storage';

describe('modeling-list-sort.storage', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('returns defaults when nothing is stored', () => {
    expect(readStoredModelingListSortModes()).toEqual(defaultModelingListSortModes());
  });

  it('persists and restores valid per-folder modes', () => {
    const modes = {
      ...defaultModelingListSortModes(),
      models: 'asc' as const,
      parameters: 'desc' as const,
    };
    storeModelingListSortModes(modes);
    expect(localStorage.getItem(MODELING_LIST_SORT_STORAGE_KEY)).toContain('"models":"asc"');
    expect(readStoredModelingListSortModes()).toEqual(modes);
  });

  it('ignores invalid JSON and unknown mode values', () => {
    localStorage.setItem(MODELING_LIST_SORT_STORAGE_KEY, '{not-json');
    expect(readStoredModelingListSortModes()).toEqual(defaultModelingListSortModes());

    localStorage.setItem(
      MODELING_LIST_SORT_STORAGE_KEY,
      JSON.stringify({ models: 'sideways', responses: 'asc', unexpected: 'asc' }),
    );
    expect(readStoredModelingListSortModes()).toEqual({
      ...defaultModelingListSortModes(),
      responses: 'asc',
    });
  });

  it('updates one folder and skips no-op writes', () => {
    const initial = defaultModelingListSortModes();
    expect(applyModelingListSortMode(initial, 'models', 'document')).toBe(initial);

    const next = applyModelingListSortMode(initial, 'models', 'asc');
    expect(next.models).toBe('asc');
    expect(next).not.toBe(initial);
    expect(readStoredModelingListSortModes().models).toBe('asc');
  });
});
