import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, map, Observable, of, switchMap, tap, throwError } from 'rxjs';

import type { Ruleset, RulesetDetail } from './ruleset.types';
import {
  RULESET_CONTENT_MAX_CHARS,
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
} from './ruleset.types';
import { RulesetsApiService } from './rulesets-api.service';

export type RulesetMutationResult =
  | { ok: true; item: RulesetDetail }
  | { ok: false; message: string };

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
        this.items.set(items);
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
    return this.api.getAdmin(id).pipe(
      catchError(() => of(null)),
    );
  }

  create(input: {
    name: string;
    description: string;
    content: string;
  }): Observable<RulesetMutationResult> {
    const validationError = validateRulesetFields(input);
    if (validationError) {
      return of({ ok: false, message: validationError });
    }

    return this.api.create(input).pipe(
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

  update(
    id: string,
    input: { name: string; description: string; content: string },
  ): Observable<RulesetMutationResult> {
    const validationError = validateRulesetFields(input);
    if (validationError) {
      return of({ ok: false, message: validationError });
    }

    return this.api.update(id, input).pipe(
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
    return this.api.delete(id).pipe(
      tap(() => {
        this.items.update((current) => current.filter((item) => item.id !== id));
      }),
      catchError((error: unknown) => throwError(() => error)),
    );
  }

  /** Refresh list after detail mutations that may change slug/name. */
  refreshAfterMutation(): Observable<Ruleset[]> {
    return this.reload().pipe(switchMap((items) => of(items)));
  }
}

export const validateRulesetFields = (input: {
  name: string;
  description: string;
  content: string;
}): string | null => {
  const name = input.name.trim();
  const description = input.description.trim();
  const content = input.content;

  if (!name) {
    return 'Name is required.';
  }
  if (name.length > RULESET_NAME_MAX) {
    return `Name must be at most ${RULESET_NAME_MAX} characters.`;
  }
  if (description.length > RULESET_DESCRIPTION_MAX) {
    return `Description must be at most ${RULESET_DESCRIPTION_MAX} characters.`;
  }
  if (!content.trim()) {
    return 'YAML content is required.';
  }
  if (content.length > RULESET_CONTENT_MAX_CHARS) {
    return `Content must be at most ${RULESET_CONTENT_MAX_CHARS} characters.`;
  }
  return null;
};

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
