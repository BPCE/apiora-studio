import { DEFAULT_GUIDELINES } from './default-guidelines.data';
import type { Guideline } from './guideline.types';
import { GUIDELINE_CONTENT_MAX, GUIDELINE_TITLE_MAX } from './guideline.types';

export type GuidelineMutationResult =
  | { ok: true; item: Guideline }
  | { ok: false; message: string };

export type GuidelineSort = 'recent' | 'title-asc' | 'title-desc';

export const guidelineLastActivity = (item: Guideline): string =>
  item.updatedAt ?? item.createdAt;

export const sortGuidelines = (
  items: readonly Guideline[],
  sortBy: GuidelineSort,
): Guideline[] => {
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

export const makeGuidelineId = (): string =>
  `gl-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;

export const normalizeGuideline = (item: Partial<Guideline> & { description?: string }): Guideline => {
  const title = String(item.title ?? '').trim();
  const content = String(item.content ?? item.description ?? '').trim();
  return {
    id: item.id && String(item.id).trim() ? String(item.id) : makeGuidelineId(),
    title,
    content,
    createdAt: item.createdAt ?? new Date().toISOString(),
    updatedAt: item.updatedAt ?? null,
  };
};

export const seedGuidelines = (): Guideline[] =>
  DEFAULT_GUIDELINES.map((item) =>
    normalizeGuideline({
      ...item,
      createdAt: new Date().toISOString(),
    }),
  );

const validateFields = (title: string, content: string): string | null => {
  if (!title || !content) {
    return 'Title and content are required.';
  }
  if (title.length > GUIDELINE_TITLE_MAX) {
    return `Title must be at most ${GUIDELINE_TITLE_MAX} characters.`;
  }
  if (content.length > GUIDELINE_CONTENT_MAX) {
    return `Content must be at most ${GUIDELINE_CONTENT_MAX} characters.`;
  }
  return null;
};

export const createGuidelineRecord = (input: {
  title: string;
  content: string;
}): GuidelineMutationResult => {
  const title = input.title.trim();
  const content = input.content.trim();
  const error = validateFields(title, content);
  if (error) {
    return { ok: false, message: error };
  }

  const item = normalizeGuideline({ title, content, createdAt: new Date().toISOString() });
  return { ok: true, item };
};

export const updateGuidelineRecord = (
  items: readonly Guideline[],
  id: string,
  input: { title: string; content: string },
): GuidelineMutationResult => {
  const title = input.title.trim();
  const content = input.content.trim();
  const error = validateFields(title, content);
  if (error) {
    return { ok: false, message: error };
  }

  const current = items.find((item) => item.id === id);
  if (!current) {
    return { ok: false, message: 'Guideline not found.' };
  }

  return {
    ok: true,
    item: normalizeGuideline({
      id: current.id,
      title,
      content,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    }),
  };
};

export const parseGuidelinesJson = (raw: string | null): Guideline[] | null => {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return null;
    }
    const items = parsed
      .map((item) => normalizeGuideline(item as Partial<Guideline>))
      .filter((item) => item.title && item.content);
    return items.length ? items : null;
  } catch {
    return null;
  }
};

export const truncateGuidelinePreview = (value: string, maxLength = 160): string => {
  const text = value.trim();
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
};
