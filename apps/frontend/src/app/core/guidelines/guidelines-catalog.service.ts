import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, map, Observable, of, tap, throwError } from 'rxjs';

import type { Guideline } from './guideline.types';
import { GuidelinesApiService } from './guidelines-api.service';
import {
  sortGuidelinesByPosition,
  validateGuidelineFields,
  type GuidelineMutationResult,
  type GuidelineReorderResult,
} from './guidelines-catalog.util';

@Injectable({ providedIn: 'root' })
export class GuidelinesCatalogService {
  private readonly api = inject(GuidelinesApiService);
  private readonly items = signal<Guideline[]>([]);
  private readonly loaded = signal(false);
  private readonly loading = signal(false);
  private readonly loadError = signal<string | null>(null);

  readonly guidelines = this.items.asReadonly();
  readonly isLoading = this.loading.asReadonly();
  readonly error = this.loadError.asReadonly();
  readonly hasLoaded = this.loaded.asReadonly();

  ensureLoaded(): void {
    if (this.loaded() || this.loading()) {
      return;
    }
    this.reload().subscribe();
  }

  reload(): Observable<Guideline[]> {
    this.loading.set(true);
    this.loadError.set(null);

    return this.api.list().pipe(
      map((response) => sortGuidelinesByPosition(response.items)),
      tap((items) => {
        this.items.set(items);
        this.loaded.set(true);
        this.loading.set(false);
      }),
      catchError((error: unknown) => {
        this.loading.set(false);
        this.loadError.set(resolveGuidelinesLoadError(error));
        return of([] as Guideline[]);
      }),
    );
  }

  create(input: { title: string; content: string }): Observable<GuidelineMutationResult> {
    const title = input.title.trim();
    const content = input.content.trim();
    const validationError = validateGuidelineFields(title, content);
    if (validationError) {
      return of({ ok: false, message: validationError });
    }

    return this.api.create({ title, content }).pipe(
      map((item) => {
        this.items.update((current) =>
          sortGuidelinesByPosition([
            ...current.filter((entry) => entry.id !== item.id),
            item,
          ]),
        );
        return { ok: true as const, item };
      }),
      catchError((error: unknown) =>
        of({ ok: false as const, message: resolveMutationError(error) }),
      ),
    );
  }

  update(
    id: string,
    input: { title: string; content: string },
  ): Observable<GuidelineMutationResult> {
    const title = input.title.trim();
    const content = input.content.trim();
    const validationError = validateGuidelineFields(title, content);
    if (validationError) {
      return of({ ok: false, message: validationError });
    }

    return this.api.update(id, { title, content }).pipe(
      map((item) => {
        this.items.update((current) =>
          sortGuidelinesByPosition([
            ...current.filter((entry) => entry.id !== id),
            item,
          ]),
        );
        return { ok: true as const, item };
      }),
      catchError((error: unknown) =>
        of({ ok: false as const, message: resolveMutationError(error) }),
      ),
    );
  }

  /**
   * Optimistic catalogue reorder: apply `ids` order locally, call the API,
   * and roll back to the previous list if the request fails.
   */
  reorder(ids: string[]): Observable<GuidelineReorderResult> {
    const previous = this.items();
    const next = applyGuidelineOrder(previous, ids);
    if (!next) {
      return of({
        ok: false,
        message: 'Reorder must include every guideline exactly once.',
      });
    }

    this.items.set(next);

    return this.api.reorder({ ids }).pipe(
      map((response) => {
        this.items.set(sortGuidelinesByPosition(response.items));
        return { ok: true as const };
      }),
      catchError((error: unknown) => {
        this.items.set(previous);
        return of({ ok: false as const, message: resolveReorderError(error) });
      }),
    );
  }

  delete(id: string): Observable<void> {
    return this.api.delete(id).pipe(
      tap(() => {
        this.items.update((current) => current.filter((item) => item.id !== id));
      }),
      catchError((error: unknown) => throwError(() => error)),
    );
  }
}

/** Rebuild the list in `ids` order with updated `position`. Null if ids are incomplete. */
const applyGuidelineOrder = (
  current: readonly Guideline[],
  ids: readonly string[],
): Guideline[] | null => {
  if (ids.length !== current.length) {
    return null;
  }

  const byId = new Map(current.map((item) => [item.id, item]));
  const ordered: Guideline[] = [];

  for (const [position, id] of ids.entries()) {
    const item = byId.get(id);
    if (!item) {
      // Unknown or duplicate id.
      return null;
    }
    byId.delete(id);
    ordered.push({ ...item, position });
  }

  // Some catalogue ids were missing from the payload.
  if (byId.size > 0) {
    return null;
  }

  return ordered;
};

const resolveGuidelinesLoadError = (error: unknown): string => {
  if (error instanceof HttpErrorResponse && error.status === 401) {
    return 'Sign in again to load guidelines.';
  }
  return 'Could not load guidelines. Try again.';
};

const resolveMutationError = (error: unknown): string => {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Could not save guideline. Try again.';
  }
  const body = error.error as { message?: string } | null;
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (message.length > 0) {
    return message;
  }
  if (error.status === 404) {
    return 'Guideline not found.';
  }
  return 'Could not save guideline. Try again.';
};

const resolveReorderError = (error: unknown): string => {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Could not reorder guidelines. Try again.';
  }
  const body = error.error as { message?: string } | null;
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (message.length > 0) {
    return message;
  }
  return 'Could not reorder guidelines. Try again.';
};
