import { describe, expect, it } from 'vitest';

import {
  adminShowingRange,
  adminTotalPages,
  adminVisiblePages,
  clampAdminPage,
  compareByDate,
  compareByName,
  matchesAdminSearch,
  sliceAdminPage,
  toggleAdminSort,
} from './admin-list-query.util';

describe('admin-list-query.util', () => {
  it('matchesAdminSearch ignores case and trims the query', () => {
    expect(matchesAdminSearch('Acme Corp', '  acme ')).toBe(true);
    expect(matchesAdminSearch('Acme Corp', 'zeta')).toBe(false);
    expect(matchesAdminSearch('Acme Corp', '')).toBe(true);
  });

  it('toggleAdminSort flips direction on the same column', () => {
    expect(toggleAdminSort('name', 'asc', 'name')).toEqual({ key: 'name', dir: 'desc' });
    expect(toggleAdminSort('name', 'desc', 'updatedAt')).toEqual({
      key: 'updatedAt',
      dir: 'asc',
    });
    expect(toggleAdminSort('name', 'asc', 'updatedAt', 'desc')).toEqual({
      key: 'updatedAt',
      dir: 'desc',
    });
  });

  it('compareByName sorts ascending and descending', () => {
    expect(compareByName('Alpha', 'Bravo', 'asc')).toBeLessThan(0);
    expect(compareByName('Alpha', 'Bravo', 'desc')).toBeGreaterThan(0);
  });

  it('compareByDate sorts oldest or newest first', () => {
    expect(
      compareByDate('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z', 'asc'),
    ).toBeLessThan(0);
    expect(
      compareByDate('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z', 'desc'),
    ).toBeGreaterThan(0);
  });

  it('paginates items and clamps the page window', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    expect(sliceAdminPage(items, 1, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(sliceAdminPage(items, 2, 10)).toEqual([11]);
    expect(adminTotalPages(11, 10)).toBe(2);
    expect(clampAdminPage(9, 11, 10)).toBe(2);
    expect(adminShowingRange(2, 10, 11)).toEqual({ from: 11, to: 11 });
    expect(adminVisiblePages(1, 2)).toEqual([1, 2]);
    expect(adminVisiblePages(4, 10)).toEqual([2, 3, 4, 5, 6]);
  });
});
