import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, map, Observable, of, tap, throwError } from 'rxjs';

import {
  appendDevMockRulesets,
  buildDevMockRulesetDetail,
  isDevMockRulesetId,
} from './rulesets-catalog.dev-mocks';
import type { Ruleset, RulesetDetail } from './ruleset.types';
import { RULESET_DESCRIPTION_MAX, RULESET_NAME_MAX } from './ruleset.types';
import { RulesetsApiService } from './rulesets-api.service';

export type RulesetMutationResult =
  | { ok: true; item: RulesetDetail }
  | { ok: false; message: string };

export type RulesetFormInput = {
  name: string;
  description: string;
  sourceUrl: string;
  ref: string;
};

@Injectable({ providedIn: 'root' })
export class RulesetsCatalogService {
  private readonly api = inject(RulesetsApiService);
  private readonly items = signal<Ruleset[]>([]);
  private readonly loaded = signal(false);
  private readonly loading = signal(false);
  private readonly loadError = signal<string | null>(null);

  readonly rulesets = this.items.asReadonly();
  readonly isLoading = this.loading.asReadonly();
  readonly error = this.loadError.asReadonly();
  readonly hasLoaded = this.loaded.asReadonly();

  ensureLoaded(): void {
    if (this.loaded() || this.loading()) {
      return;
    }
    this.reload().subscribe();
  }

  reload(): Observable<Ruleset[]> {
    this.loading.set(true);
    this.loadError.set(null);

    return this.api.listAdmin().pipe(
      map((response) => response.items),
      tap((items) => {
        this.items.set(appendDevMockRulesets(items));
        this.loaded.set(true);
        this.loading.set(false);
      }),
      catchError((error: unknown) => {
        this.loading.set(false);
        this.loadError.set(resolveLoadError(error));
        return of([] as Ruleset[]);
      }),
    );
  }

  loadDetail(id: string): Observable<RulesetDetail | null> {
    return this.api.getAdmin(id).pipe(catchError(() => of(null)));
  }

  create(input: RulesetFormInput): Observable<RulesetMutationResult> {
    const validationError = validateCreateFields(input);
    if (validationError) {
      return of({ ok: false, message: validationError });
    }

    return this.api.create(toCreateBody(input)).pipe(
      map((item) => {
        this.items.update((current) => [
          RulesetsApiService.asRuleset(item),
          ...current.filter((entry) => entry.id !== item.id),
        ]);
        return { ok: true as const, item };
      }),
      catchError((error: unknown) =>
        of({ ok: false as const, message: resolveMutationError(error) }),
      ),
    );
  }

  update(id: string, input: RulesetFormInput): Observable<RulesetMutationResult> {
    const validationError = validateUpdateFields(input);
    if (validationError) {
      return of({ ok: false, message: validationError });
    }

    if (isDevMockRulesetId(id)) {
      const existing = this.items().find((item) => item.id === id);
      if (!existing) {
        return of({ ok: false, message: 'Ruleset not found.' });
      }
      const updated = buildDevMockRulesetDetail({
        ...existing,
        name: input.name.trim(),
        description: input.description.trim(),
        updatedAt: new Date().toISOString(),
      });
      this.items.update((current) =>
        current.map((item) => (item.id === id ? updated : item)),
      );
      return of({ ok: true as const, item: updated });
    }

    return this.api.update(id, toUpdateBody(input)).pipe(
      map((item) => {
        this.items.update((current) => [
          RulesetsApiService.asRuleset(item),
          ...current.filter((entry) => entry.id !== id),
        ]);
        return { ok: true as const, item };
      }),
      catchError((error: unknown) =>
        of({ ok: false as const, message: resolveMutationError(error) }),
      ),
    );
  }

  delete(id: string): Observable<void> {
    if (isDevMockRulesetId(id)) {
      this.items.update((current) => current.filter((item) => item.id !== id));
      return of(undefined);
    }

    return this.api.delete(id).pipe(
      tap(() => {
        this.items.update((current) => current.filter((item) => item.id !== id));
      }),
      catchError((error: unknown) => throwError(() => error)),
    );
  }
}

export const validateCreateFields = (input: RulesetFormInput): string | null => {
  const nameError = validateNameDescription(input);
  if (nameError) {
    return nameError;
  }
  if (!input.sourceUrl.trim()) {
    return 'Git URL is required.';
  }
  return null;
};

export const validateUpdateFields = (input: RulesetFormInput): string | null =>
  validateNameDescription(input);

const validateNameDescription = (input: RulesetFormInput): string | null => {
  const name = input.name.trim();
  const description = input.description.trim();

  if (!name) {
    return 'Name is required.';
  }
  if (name.length > RULESET_NAME_MAX) {
    return `Name must be at most ${RULESET_NAME_MAX} characters.`;
  }
  if (description.length > RULESET_DESCRIPTION_MAX) {
    return `Description must be at most ${RULESET_DESCRIPTION_MAX} characters.`;
  }
  return null;
};

const toCreateBody = (input: RulesetFormInput) => ({
  name: input.name.trim(),
  description: input.description.trim() || undefined,
  sourceUrl: input.sourceUrl.trim(),
  ref: input.ref.trim() || undefined,
});

const toUpdateBody = (input: RulesetFormInput) => ({
  name: input.name.trim(),
  description: input.description.trim(),
  ...(input.sourceUrl.trim()
    ? {
        sourceUrl: input.sourceUrl.trim(),
        ref: input.ref.trim() || undefined,
      }
    : {}),
});

const resolveLoadError = (error: unknown): string => {
  if (error instanceof HttpErrorResponse && error.status === 401) {
    return 'Session expired. Sign in again.';
  }
  return 'Unable to load rulesets.';
};

const resolveMutationError = (error: unknown): string => {
  if (error instanceof HttpErrorResponse) {
    if (typeof error.error?.message === 'string') {
      return error.error.message;
    }
    if (error.status === 401) {
      return 'Session expired. Sign in again.';
    }
  }
  return 'Unable to save ruleset.';
};
