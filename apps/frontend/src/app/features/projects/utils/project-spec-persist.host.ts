import { DestroyRef, type WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ToastService } from '@apiora/angular-ui';
import type { Project, ProjectStep } from '@apiora/contracts';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  filter,
  map,
  Observable,
  switchMap,
  tap,
} from 'rxjs';

import type { ProjectLintBadgeService } from '../services/project-lint-badge.service';
import type { ProjectSpecSessionService } from '../services/project-spec-session.service';
import type { ProjectsService } from '../services/projects.service';
import {
  persistProjectStepSpec,
  resolveSessionPersistYaml,
  type PersistProjectStepSpecResult,
} from './project-spec-persist.util';
import { resolveProjectSpecPersistError } from './resolve-project-create-error.util';
import { bindProjectSpecUnloadGuard, createSerialPersist } from './project-spec-save.queue';

export const PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS = 600;

export type ProjectSpecPersistSaved = PersistProjectStepSpecResult;

export function createProjectSpecPersistHost(options: {
  destroyRef: DestroyRef;
  specSession: ProjectSpecSessionService;
  projectsService: ProjectsService;
  lintBadge: ProjectLintBadgeService;
  toast: ToastService;
  step: ProjectStep;
  errorMessage: string;
  getProjectId: () => string;
  getProject: () => Project | null;
  isAutoSaveEnabled: () => boolean;
  isLoading: () => boolean;
  buildFallbackYaml: () => string;
  applySaved: (saved: ProjectSpecPersistSaved) => void;
  lintRefreshToken: WritableSignal<number>;
  afterPersist?: (saved: ProjectSpecPersistSaved) => Observable<ProjectSpecPersistSaved>;
  onError?: (error: unknown) => void;
}): {
  enqueue: () => void;
  markHydrated: () => void;
  bindUnloadGuard: () => void;
  bindAutosave: (
    source: Observable<unknown>,
    autosave?: {
      canAutosave?: () => boolean;
      extraFilter?: () => boolean;
    },
  ) => void;
} {
  let lastPersistedYaml = '';

  const sessionYaml = (): string =>
    resolveSessionPersistYaml(
      options.specSession,
      options.getProjectId(),
      options.buildFallbackYaml(),
    );

  const persist = (yaml: string) => {
    const project = options.getProject();

    if (!project) {
      return EMPTY;
    }

    const content = resolveSessionPersistYaml(options.specSession, options.getProjectId(), yaml);

    if (!content || content === lastPersistedYaml) {
      return EMPTY;
    }

    const sessionRevision = options.specSession.getRevision();
    const saved$ = persistProjectStepSpec(options.projectsService, project, options.step, content);
    const chained$ = options.afterPersist
      ? saved$.pipe(switchMap((saved) => options.afterPersist!(saved)))
      : saved$;

    return chained$.pipe(
      tap((saved) => {
        if (!options.getProject()) {
          return;
        }

        // An older acknowledgement must not overwrite edits made while its request was in flight.
        if (options.specSession.getRevision() === sessionRevision) options.applySaved(saved);

        lastPersistedYaml = saved.yaml;
        options.lintRefreshToken.update((token) => token + 1);
        options.lintBadge.refresh(options.getProjectId(), options.destroyRef, true);
      }),
      catchError((error) => {
        options.toast.show(resolveProjectSpecPersistError(error, options.errorMessage), {
          variant: 'danger',
        });
        options.onError?.(error);
        return EMPTY;
      }),
    );
  };

  const persistQueue = createSerialPersist(options.destroyRef, persist);

  return {
    enqueue: () => persistQueue.enqueue(sessionYaml()),
    markHydrated: () => {
      lastPersistedYaml = sessionYaml();
    },
    bindUnloadGuard: () => {
      bindProjectSpecUnloadGuard(options.destroyRef, () => {
        if (persistQueue.isBusy()) {
          return true;
        }

        if (!options.isAutoSaveEnabled() || options.isLoading()) {
          return false;
        }

        return sessionYaml() !== lastPersistedYaml;
      });
    },
    bindAutosave: (source, autosave) => {
      source
        .pipe(
          takeUntilDestroyed(options.destroyRef),
          debounceTime(PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS),
          filter(() =>
            autosave?.canAutosave
              ? autosave.canAutosave()
              : options.isAutoSaveEnabled() && !options.isLoading(),
          ),
          map(() => sessionYaml()),
          distinctUntilChanged(),
          filter((yaml) => yaml !== lastPersistedYaml && (autosave?.extraFilter?.() ?? true)),
          tap((yaml) => persistQueue.enqueue(yaml)),
        )
        .subscribe();
    },
  };
}
