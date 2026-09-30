import type { Guideline } from './guideline.types';
import { GUIDELINE_TITLE_MAX } from './guideline.types';

export type GuidelineMutationResult =
  | { ok: true; item: Guideline }
  | { ok: false; message: string };

export type GuidelineReorderResult = { ok: true } | { ok: false; message: string };

export type GuidelineSort = 'manual' | 'recent' | 'title-asc' | 'title-desc';

export const guidelineLastActivity = (item: Guideline): string => item.updatedAt;

export const filterGuidelines = (
  items: readonly Guideline[],
  query: string,
): Guideline[] => {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return [...items];
  }
  return items.filter((item) => {
    const title = item.title.toLowerCase();
    const preview = guidelinePlainTextPreview(item.content).toLowerCase();
    return title.includes(needle) || preview.includes(needle);
  });
};

export const sortGuidelinesByPosition = (items: readonly Guideline[]): Guideline[] =>
  [...items].sort((left, right) => {
    if (left.position !== right.position) {
      return left.position - right.position;
    }
    return left.title.localeCompare(right.title, undefined, { sensitivity: 'base' });
  });

export const sortGuidelines = (items: readonly Guideline[], sortBy: GuidelineSort): Guideline[] => {
  if (sortBy === 'manual') {
    return sortGuidelinesByPosition(items);
  }
  const copy = [...items];
  if (sortBy === 'title-asc') {
    return copy.sort((left, right) =>
      left.title.localeCompare(right.title, undefined, { sensitivity: 'base' }),
    );
  }
  if (sortBy === 'title-desc') {
    return copy.sort((left, right) =>
      right.title.localeCompare(left.title, undefined, { sensitivity: 'base' }),
    );
  }
  return copy.sort((left, right) =>
    guidelineLastActivity(right).localeCompare(guidelineLastActivity(left)),
  );
};

export const validateGuidelineFields = (title: string, content: string): string | null => {
  const trimmedTitle = title.trim();
  const trimmedContent = content.trim();
  if (!trimmedTitle || !trimmedContent) {
    return 'Title and content are required.';
  }
  if (trimmedTitle.length > GUIDELINE_TITLE_MAX) {
    return `Title must be at most ${GUIDELINE_TITLE_MAX} characters.`;
  }
  return null;
};

/** Plain-text excerpt of guideline markdown for list/table previews (no raw MD syntax). */
export const guidelinePlainTextPreview = (markdown: string): string => {
  const withoutFences = markdown
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  return withoutFences
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}([-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\|.*\|$/gm, ' ')
    .replace(/^[-*_]{3,}\s*$/gm, ' ')
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

export const truncateGuidelinePreview = (value: string, maxLength = 160): string => {
  const text = guidelinePlainTextPreview(value);
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
};
