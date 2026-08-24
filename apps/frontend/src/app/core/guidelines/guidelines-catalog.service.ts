import { Injectable, signal } from '@angular/core';

import {
  GUIDELINES_STORAGE_KEY,
  type Guideline,
} from './guideline.types';
import {
  createGuidelineRecord,
  parseGuidelinesJson,
  seedGuidelines,
  updateGuidelineRecord,
  type GuidelineMutationResult,
} from './guidelines-catalog.util';

const readStoredGuidelines = (): Guideline[] => {
  if (typeof localStorage === 'undefined') {
    return seedGuidelines();
  }
  const stored = parseGuidelinesJson(localStorage.getItem(GUIDELINES_STORAGE_KEY));
  if (stored) {
    return stored;
  }
  const seeded = seedGuidelines();
  localStorage.setItem(GUIDELINES_STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
};

const persistGuidelines = (items: readonly Guideline[]): void => {
  if (typeof localStorage === 'undefined') {
    return;
  }
  localStorage.setItem(GUIDELINES_STORAGE_KEY, JSON.stringify(items));
};

@Injectable({ providedIn: 'root' })
export class GuidelinesCatalogService {
  private readonly items = signal<Guideline[]>(readStoredGuidelines());

  readonly guidelines = this.items.asReadonly();

  create(input: { title: string; content: string }): GuidelineMutationResult {
    const result = createGuidelineRecord(input);
    if (!result.ok) {
      return result;
    }
    this.items.update((current) => {
      const next = [result.item, ...current];
      persistGuidelines(next);
      return next;
    });
    return result;
  }

  update(id: string, input: { title: string; content: string }): GuidelineMutationResult {
    const result = updateGuidelineRecord(this.items(), id, input);
    if (!result.ok) {
      return result;
    }
    this.items.update((current) => {
      const next = [result.item, ...current.filter((item) => item.id !== id)];
      persistGuidelines(next);
      return next;
    });
    return result;
  }

  delete(id: string): void {
    this.items.update((current) => {
      const next = current.filter((item) => item.id !== id);
      persistGuidelines(next);
      return next;
    });
  }
}
