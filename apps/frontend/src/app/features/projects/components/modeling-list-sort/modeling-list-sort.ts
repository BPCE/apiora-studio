export type ModelingListSortMode = 'document' | 'asc' | 'desc';

export const MODELING_LIST_SORT_MODES: readonly ModelingListSortMode[] = [
  'document',
  'asc',
  'desc',
] as const;

export const MODELING_LIST_SORT_LABELS: Record<ModelingListSortMode, string> = {
  document: 'Default order',
  asc: 'A–Z',
  desc: 'Z–A',
};

export function nextModelingListSortMode(mode: ModelingListSortMode): ModelingListSortMode {
  const index = MODELING_LIST_SORT_MODES.indexOf(mode);
  return MODELING_LIST_SORT_MODES[(index + 1) % MODELING_LIST_SORT_MODES.length] ?? 'document';
}

export function isModelingListSortMode(value: unknown): value is ModelingListSortMode {
  return value === 'document' || value === 'asc' || value === 'desc';
}

export function compareModelingListLabels(left: string, right: string): number {
  return left.localeCompare(right, undefined, { sensitivity: 'base', numeric: true });
}

/**
 * Presentation-only projection. Never mutates `items` or the underlying document order.
 * Document mode returns the same array reference.
 */
export function sortModelingListItems<T>(
  items: readonly T[],
  getLabel: (item: T) => string,
  mode: ModelingListSortMode,
): T[] {
  if (mode === 'document' || items.length < 2) {
    return items as T[];
  }

  const direction = mode === 'asc' ? 1 : -1;
  return items
    .map((item, index) => ({ item, index, label: getLabel(item) }))
    .sort((left, right) => {
      const byLabel = compareModelingListLabels(left.label, right.label) * direction;
      return byLabel !== 0 ? byLabel : left.index - right.index;
    })
    .map((entry) => entry.item);
}

export function isModelingListReorderLocked(
  sortMode: ModelingListSortMode,
  searchQuery = '',
): boolean {
  return sortMode !== 'document' || !!searchQuery.trim();
}
