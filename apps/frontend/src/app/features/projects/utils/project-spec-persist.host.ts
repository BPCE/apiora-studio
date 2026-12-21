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
import { createSpecSaveScheduler, type SpecSaveSchedule } from './project-spec-save.scheduler';

export const PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS = 600;

export type ProjectSpecPersistSaved = PersistProjectStepSpecResult;

export function confirmOversizedDraftExit(): boolean {
  return window.confirm(
    'This oversized draft cannot be saved. Stay and choose Download unsaved draft in Code Editor before leaving or reloading. Leave anyway?',
  );
}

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
  coalesce?: SpecSaveSchedule;
  afterPersist?: (saved: ProjectSpecPersistSaved) => Observable<ProjectSpecPersistSaved>;
  onError?: (error: unknown) => void;
}): {
  enqueue: () => void;
  flush: () => void;
  canLeave: () => Promise<boolean>;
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

    const projectId = project.id;
    const sessionRevision = options.specSession.getRevision();
    const saved$ = persistProjectStepSpec(options.projectsService, project, options.step, content);
    const chained$ = options.afterPersist
      ? saved$.pipe(switchMap((saved) => options.afterPersist!(saved)))
      : saved$;

    return chained$.pipe(
      tap((saved) => {
        options.specSession.acknowledgeYaml(projectId, saved.yaml);
        if (!options.getProject() || options.getProjectId() !== projectId) {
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

  const scheduler = options.coalesce
    ? createSpecSaveScheduler(() => persistQueue.enqueue(sessionYaml()), options.coalesce)
    : null;
  options.destroyRef.onDestroy(() => scheduler?.cancel());
  const enqueue = () => {
    if (sessionYaml() === lastPersistedYaml && !persistQueue.isBusy()) {
      scheduler?.cancel();
      return;
    }
    if (scheduler) scheduler.schedule();
    else persistQueue.enqueue(sessionYaml());
  };
  const flush = () => {
    if (scheduler?.isPending()) scheduler.flush();
    else if (sessionYaml() !== lastPersistedYaml) persistQueue.enqueue(sessionYaml());
  };
  const canLeave = async () => {
    if (options.isLoading()) return true;
    flush();
    // Stay mounted while the serial queue resolves preconditions/retries. A stalled request
    // must not trap navigation indefinitely or imply that an asynchronous close is durable.
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        persistQueue.whenIdle(),
        new Promise<void>((resolve) => {
          deadline = setTimeout(resolve, 10000);
        }),
      ]);
    } finally {
      if (deadline !== undefined) clearTimeout(deadline);
    }
    if (options.specSession.hasOversizedDraft(options.getProjectId())) {
      return confirmOversizedDraftExit();
    }
    if (!persistQueue.isBusy() && sessionYaml() === lastPersistedYaml) return true;
    return window.confirm(
      'Your latest changes are not saved. Leave this page? The draft remains in this browser session; closing or reloading the browser may lose it.',
    );
  };

  return {
    enqueue,
    flush,
    canLeave,
    markHydrated: () => {
      const yaml = sessionYaml();
      const projectId = options.getProjectId();
      const acknowledged = options.specSession.getAcknowledgedYaml(projectId);
      lastPersistedYaml =
        options.coalesce &&
        acknowledged !== undefined &&
        options.specSession.get(projectId)?.origin !== 'server'
          ? acknowledged
          : yaml;
      options.specSession.acknowledgeYaml(projectId, lastPersistedYaml);
      if (scheduler && yaml !== lastPersistedYaml) scheduler.schedule();
    },
    bindUnloadGuard: () => {
      bindProjectSpecUnloadGuard(options.destroyRef, () => {
        if (options.specSession.hasOversizedDraft(options.getProjectId())) return true;
        if (persistQueue.isBusy() || scheduler?.isPending()) {
          return true;
        }

        if (!options.isAutoSaveEnabled() || options.isLoading()) {
          return false;
        }

        return sessionYaml() !== lastPersistedYaml;
      });
    },
    bindAutosave: (source, autosave) => {
      const edits = source.pipe(takeUntilDestroyed(options.destroyRef));
      const scheduled = options.coalesce
        ? edits
        : edits.pipe(debounceTime(PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS));
      scheduled
        .pipe(
          filter(() =>
            autosave?.canAutosave
              ? autosave.canAutosave()
              : options.isAutoSaveEnabled() && !options.isLoading(),
          ),
          map(() => sessionYaml()),
          distinctUntilChanged(),
          filter(
            (yaml) =>
              (yaml !== lastPersistedYaml || (!!options.coalesce && persistQueue.isBusy())) &&
              (autosave?.extraFilter?.() ?? true),
          ),
          tap(() => enqueue()),
        )
        .subscribe();
    },
  };
}
