import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, map, Observable, of, tap, throwError } from 'rxjs';

import type { Ruleset, RulesetDetail } from './ruleset.types';
import { RULESET_DESCRIPTION_MAX, RULESET_NAME_MAX } from './ruleset.types';
import { RulesetsApiService } from './rulesets-api.service';

export type RulesetMutationResult =
  | { ok: true; item: RulesetDetail }
  | { ok: false; message: string };

export type RulesetFormInput = {
  name: string;
  description: string;
  repoUrl: string;
  ref: string;
  entryPath: string;
  /** Present for private repos only; never persisted client-side beyond the request. */
  gitToken?: string;
  visibility: 'public' | 'private';
  /** Update only: re-import when repository fields changed. */
  reimportGit?: boolean;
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
        of({
          ok: false as const,
          message: resolveMutationError(error),
        }),
      ),
    );
  }

  update(id: string, input: RulesetFormInput): Observable<RulesetMutationResult> {
    const validationError = validateUpdateFields(input);
    if (validationError) {
      return of({ ok: false, message: validationError });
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
        of({
          ok: false as const,
          message: resolveMutationError(error),
        }),
      ),
    );
  }

  sync(id: string, gitToken?: string): Observable<RulesetMutationResult> {
    return this.api.sync(id, gitToken ? { gitToken } : {}).pipe(
      map((item) => {
        this.items.update((current) => [
          RulesetsApiService.asRuleset(item),
          ...current.filter((entry) => entry.id !== id),
        ]);
        return { ok: true as const, item };
      }),
      catchError((error: unknown) =>
        of({
          ok: false as const,
          message: resolveMutationError(error, 'Unable to sync ruleset.'),
        }),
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

export const validateCreateFields = (input: RulesetFormInput): string | null => {
  const nameError = validateNameDescription(input);
  if (nameError) {
    return nameError;
  }

  if (!input.repoUrl.trim()) {
    return 'Repository URL is required.';
  }
  if (input.visibility === 'private' && !input.gitToken?.trim()) {
    return 'Git token is required for private repositories.';
  }
  return null;
};

export const validateUpdateFields = (input: RulesetFormInput): string | null => {
  return validateNameDescription(input);
};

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

const toCreateBody = (input: RulesetFormInput) => {
  const entryPath = input.entryPath.trim();
  const gitToken =
    input.visibility === 'private' ? input.gitToken?.trim() : undefined;

  return {
    name: input.name.trim(),
    description: input.description.trim() || undefined,
    repoUrl: input.repoUrl.trim(),
    ref: input.ref.trim() || undefined,
    ...(entryPath ? { entryPath } : {}),
    ...(gitToken ? { gitToken } : {}),
  };
};

const toUpdateBody = (input: RulesetFormInput) => {
  const repoUrl = input.repoUrl.trim();
  const entryPath = input.entryPath.trim();
  const ref = input.ref.trim();
  const gitToken = input.gitToken?.trim();

  return {
    name: input.name.trim(),
    description: input.description.trim(),
    ...(input.reimportGit && repoUrl
      ? {
          repoUrl,
          entryPath: entryPath || null,
          ...(ref ? { ref } : {}),
        }
      : {}),
    ...(input.reimportGit && gitToken ? { gitToken } : {}),
  };
};

const resolveLoadError = (error: unknown): string => {
  if (error instanceof HttpErrorResponse && error.status === 401) {
    return 'Session expired. Sign in again.';
  }
  return 'Unable to load rulesets.';
};

const resolveMutationError = (
  error: unknown,
  fallback = 'Unable to save ruleset.',
): string => {
  if (error instanceof HttpErrorResponse) {
    const message = error.error?.message;
    if (typeof message === 'string' && message.trim()) {
      return message;
    }
    if (Array.isArray(message) && message.length > 0) {
      return message.map(String).join(' ');
    }
    if (error.status === 401) {
      return 'Session expired. Sign in again.';
    }
    if (error.status === 0) {
      return 'Backend unreachable. Is the API running on :3000?';
    }
  }
  return fallback;
};
