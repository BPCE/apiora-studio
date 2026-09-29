export type AdminSortDir = 'asc' | 'desc';

export const ADMIN_PAGE_SIZES = [10, 25, 50] as const;
export type AdminPageSize = (typeof ADMIN_PAGE_SIZES)[number];

export const matchesAdminSearch = (haystack: string, query: string): boolean => {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return haystack.toLowerCase().includes(needle);
};

export const toggleAdminSort = <T extends string>(
  currentKey: T,
  currentDir: AdminSortDir,
  nextKey: T,
  initialDir: AdminSortDir = 'asc',
): { key: T; dir: AdminSortDir } => {
  if (currentKey === nextKey) {
    return { key: nextKey, dir: currentDir === 'asc' ? 'desc' : 'asc' };
  }
  return { key: nextKey, dir: initialDir };
};

export const compareByName = (left: string, right: string, direction: AdminSortDir): number => {
  const result = left.localeCompare(right, undefined, { sensitivity: 'base' });
  return direction === 'asc' ? result : -result;
};

export const compareByDate = (leftIso: string, rightIso: string, direction: AdminSortDir): number => {
  const result = leftIso.localeCompare(rightIso);
  return direction === 'asc' ? result : -result;
};

export const isAdminPageSize = (value: number): value is AdminPageSize =>
  (ADMIN_PAGE_SIZES as readonly number[]).includes(value);

export const adminTotalPages = (total: number, pageSize: number): number =>
  Math.max(1, Math.ceil(Math.max(0, total) / pageSize));

export const clampAdminPage = (page: number, total: number, pageSize: number): number =>
  Math.min(Math.max(1, page), adminTotalPages(total, pageSize));

export const sliceAdminPage = <T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): T[] => {
  const safePage = clampAdminPage(page, items.length, pageSize);
  const start = (safePage - 1) * pageSize;
  return items.slice(start, start + pageSize);
};

export const adminShowingRange = (
  page: number,
  pageSize: number,
  total: number,
): { from: number; to: number } => {
  if (total === 0) {
    return { from: 0, to: 0 };
  }
  const safePage = clampAdminPage(page, total, pageSize);
  return {
    from: (safePage - 1) * pageSize + 1,
    to: Math.min(safePage * pageSize, total),
  };
};

export const adminVisiblePages = (page: number, totalPages: number): number[] => {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  return Array.from({ length: 5 }, (_, index) => start + index);
};
