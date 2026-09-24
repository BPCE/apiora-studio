import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, map, Observable, of, tap, throwError } from 'rxjs';

import type { InfoExtension } from './info-extension.types';
import { InfoExtensionsApiService } from './info-extensions-api.service';

export type InfoExtensionMutationResult =
  | { ok: true; item: InfoExtension }
  | { ok: false; message: string };

@Injectable({ providedIn: 'root' })
export class InfoExtensionsCatalogService {
  private readonly api = inject(InfoExtensionsApiService);
  private readonly items = signal<InfoExtension[]>([]);
  private readonly loaded = signal(false);
  private readonly loading = signal(false);
  private readonly loadError = signal<string | null>(null);

  readonly extensions = this.items.asReadonly();
  readonly isLoading = this.loading.asReadonly();
  readonly error = this.loadError.asReadonly();
  readonly hasLoaded = this.loaded.asReadonly();

  ensureLoaded(): void {
    if (this.loaded() || this.loading()) {
      return;
    }
    this.reload().subscribe();
  }

  reload(): Observable<InfoExtension[]> {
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
        this.loadError.set(resolveLoadError(error));
        return of([] as InfoExtension[]);
      }),
    );
  }

  create(input: { key: string; value: string }): Observable<InfoExtensionMutationResult> {
    return this.api.create({ key: input.key.trim(), value: input.value.trim() }).pipe(
      map((item) => {
        this.items.update((current) =>
          [...current.filter((entry) => entry.id !== item.id), item].sort(byKey),
        );
        return { ok: true as const, item };
      }),
      catchError((error: unknown) => of({ ok: false as const, message: resolveMutationError(error) })),
    );
  }

  update(
    id: string,
    input: { key: string; value: string },
  ): Observable<InfoExtensionMutationResult> {
    return this.api.update(id, { key: input.key.trim(), value: input.value.trim() }).pipe(
      map((item) => {
        this.items.update((current) =>
          [...current.filter((entry) => entry.id !== id), item].sort(byKey),
        );
        return { ok: true as const, item };
      }),
      catchError((error: unknown) => of({ ok: false as const, message: resolveMutationError(error) })),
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

const byKey = (left: InfoExtension, right: InfoExtension): number =>
  left.key.localeCompare(right.key);

const resolveLoadError = (error: unknown): string => {
  if (error instanceof HttpErrorResponse && error.status === 401) {
    return 'Sign in again to load extensions.';
  }
  return 'Could not load extensions. Try again.';
};

const resolveMutationError = (error: unknown): string => {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Could not save extension. Try again.';
  }
  const body = error.error as { message?: string | string[] } | null;
  const raw = body?.message;
  const message = Array.isArray(raw) ? raw.join(' ') : typeof raw === 'string' ? raw.trim() : '';
  if (message.length > 0) {
    return message;
  }
  if (error.status === 404) {
    return 'Extension not found.';
  }
  if (error.status === 409) {
    return 'An extension with this key already exists.';
  }
  return 'Could not save extension. Try again.';
};
