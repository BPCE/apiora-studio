import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, map, Observable, of, tap, throwError } from 'rxjs';

import type { Guideline } from './guideline.types';
import { GuidelinesApiService } from './guidelines-api.service';
import { validateGuidelineFields, type GuidelineMutationResult } from './guidelines-catalog.util';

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
      map((response) => response.items),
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
        this.items.update((current) => [item, ...current.filter((entry) => entry.id !== item.id)]);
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
        this.items.update((current) => [item, ...current.filter((entry) => entry.id !== id)]);
        return { ok: true as const, item };
      }),
      catchError((error: unknown) =>
        of({ ok: false as const, message: resolveMutationError(error) }),
      ),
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
