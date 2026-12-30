import { randomUUID } from 'node:crypto';

import { DestroyRef, signal } from '@angular/core';
import { type Observable, map, of, Subject, take, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ToastService } from '@apiora/angular-ui';
import type { Project } from '@apiora/contracts';

import type { ProjectLintBadgeService } from '../services/project-lint-badge.service';
import { ProjectSpecSessionService } from '../services/project-spec-session.service';
import type { ProjectsService } from '../services/projects.service';
import {
  createProjectSpecPersistHost,
  PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS,
  type ProjectSpecPersistSaved,
} from './project-spec-persist.host';
import {
  PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE,
  PROJECT_VERSION_ALREADY_EXISTS_MESSAGE,
} from './resolve-project-create-error.util';
import type { SpecSaveSchedule } from './project-spec-save.scheduler';
import { applyCodeEditorYaml, applyFormExport } from './project-spec-session.engine';

const WORKSPACE_ID = randomUUID();
const PROJECT_ID = randomUUID();

const PASTED_YAML = `openapi: 3.0.2
info:
  title: Swagger Petstore
  version: 1.0.0
tags:
  - name: pet
    description: Everything about your Pets
    externalDocs:
      description: Find out more
      url: http://swagger.io
paths:
  /pet:
    post:
      summary: Add a new pet to the store
`;

const STUBBY_DUMP = `openapi: 3.0.2
info:
  title: Swagger Petstore
  version: 1.0.0
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: kept
  whats: []
tags:
  - name: pet
paths:
  /pet:
    post:
      summary: Add a new pet to the store
`;

const MINIMAL_YAML = `openapi: 3.0.3
info:
  title: rere
  version: 1.0.0
paths: {}
`;

function sampleProject(): Project {
  return {
    id: PROJECT_ID,
    workspaceId: WORKSPACE_ID,
    title: 'rere',
    slug: 'rere',
    description: '',
    projectType: 'rest',
    specFamily: 'openapi',
    specVersion: '3.0.3',
    documentVersion: '1.0.0',
    currentStep: 'info',
    activeRulesetId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function fakeDestroyRef(): { destroyRef: DestroyRef; destroy: () => void } {
  const callbacks: Array<() => void> = [];
  return {
    destroyRef: {
      onDestroy: (callback: () => void) => {
        callbacks.push(callback);
        return () => undefined;
      },
    } as unknown as DestroyRef,
    destroy: () => {
      for (const callback of callbacks) {
        callback();
      }
    },
  };
}

function createHarness(options?: {
  afterPersist?: Parameters<typeof createProjectSpecPersistHost>[0]['afterPersist'];
  isAutoSaveEnabled?: () => boolean;
  isLoading?: () => boolean;
  getProject?: () => Project | null;
  fallbackYaml?: string;
  coalesce?: SpecSaveSchedule;
  session?: ProjectSpecSessionService;
}) {
  const session = options?.session ?? new ProjectSpecSessionService();
  const project = sampleProject();
  let currentProject: Project | null = project;
  const saveSpec = vi.fn((_id: string, content: string) =>
    of({ format: 'yaml' as const, content }),
  );
  const getSpec = vi.fn();
  const update = vi.fn(() => of(project));
  const toast = { show: vi.fn() };
  const lintBadge = { refresh: vi.fn() };
  const applySaved = vi.fn();
  const lintRefreshToken = signal(0);
  const { destroyRef, destroy } = fakeDestroyRef();

  const host = createProjectSpecPersistHost({
    destroyRef,
    specSession: session,
    projectsService: { saveSpec, getSpec, update } as unknown as ProjectsService,
    lintBadge: lintBadge as unknown as ProjectLintBadgeService,
    toast: toast as unknown as ToastService,
    step: 'info',
    coalesce: options?.coalesce,
    errorMessage: 'Could not save API info.',
    getProjectId: () => PROJECT_ID,
    getProject: options?.getProject ?? (() => currentProject),
    isAutoSaveEnabled: options?.isAutoSaveEnabled ?? (() => true),
    isLoading: options?.isLoading ?? (() => false),
    buildFallbackYaml: () => options?.fallbackYaml ?? STUBBY_DUMP,
    applySaved,
    lintRefreshToken,
    afterPersist: options?.afterPersist,
  });

  return {
    host,
    session,
    project,
    saveSpec,
    getSpec,
    update,
    toast,
    lintBadge,
    applySaved,
    lintRefreshToken,
    destroy,
    setProject: (next: Project | null) => {
      currentProject = next;
    },
  };
}

describe('createProjectSpecPersistHost', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('PUTs locked export plus studio extensions and never GETs the spec', () => {
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);

    harness.host.enqueue();

    expect(harness.getSpec).not.toHaveBeenCalled();
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    const yaml = String(harness.saveSpec.mock.calls[0]?.[1] ?? '');
    expect(yaml).toContain('externalDocs');
    expect(yaml).toContain('http://swagger.io');
    expect(yaml).toContain('x-apiora-needs');
    expect(yaml).toContain('whos: kept');
    expect(harness.applySaved).toHaveBeenCalledTimes(1);
    expect(harness.lintRefreshToken()).toBe(1);
    expect(harness.lintBadge.refresh).toHaveBeenCalledWith(PROJECT_ID, expect.anything(), true);
    harness.destroy();
  });

  it('skips persist when yaml matches the last successful PUT', () => {
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);

    harness.host.enqueue();
    harness.host.enqueue();

    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    harness.destroy();
  });

  it('skips persist after markHydrated when the session has not moved', () => {
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    harness.host.enqueue();

    expect(harness.saveSpec).not.toHaveBeenCalled();
    harness.destroy();
  });

  it('does not treat yaml as persisted until PUT succeeds', () => {
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);

    const gate = new Subject<void>();
    harness.saveSpec.mockImplementation((_id: string, content: string) =>
      gate.pipe(
        take(1),
        map(() => ({ format: 'yaml' as const, content })),
      ),
    );

    harness.host.enqueue();
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    expect(harness.applySaved).not.toHaveBeenCalled();

    harness.host.enqueue();
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);

    gate.next();
    gate.complete();

    expect(harness.applySaved).toHaveBeenCalledTimes(1);
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);

    harness.host.enqueue();
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    harness.destroy();
  });

  it('toasts on persist error and retries the same yaml', () => {
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);
    harness.saveSpec.mockReturnValue(throwError(() => new Error('network')));

    harness.host.enqueue();

    expect(harness.toast.show).toHaveBeenCalledWith('Could not save API info.', {
      variant: 'danger',
    });
    expect(harness.applySaved).not.toHaveBeenCalled();
    expect(harness.lintRefreshToken()).toBe(0);

    harness.saveSpec.mockImplementation((_id: string, content: string) =>
      of({ format: 'yaml' as const, content }),
    );
    harness.host.enqueue();

    expect(harness.saveSpec).toHaveBeenCalledTimes(2);
    expect(harness.applySaved).toHaveBeenCalledTimes(1);
    harness.destroy();
  });

  it('toasts that the version already exists on 409', () => {
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);
    harness.saveSpec.mockReturnValue(
      throwError(() => ({
        status: 409,
        error: {
          message: 'A project with this name, spec version, and document version already exists.',
        },
      })),
    );

    harness.host.enqueue();

    expect(harness.toast.show).toHaveBeenCalledWith(PROJECT_VERSION_ALREADY_EXISTS_MESSAGE, {
      variant: 'danger',
    });
    harness.destroy();
  });

  it.each(['RULESET_VERSION_UNAVAILABLE', 'SPEC_SAVE_IDENTITY_CONFLICT'])(
    'preserves the autosave draft for %s and allows retry',
    (code) => {
      const harness = createHarness();
      applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
      harness.saveSpec.mockReturnValue(throwError(() => ({ status: 409, error: { code } })));
      harness.host.enqueue();
      expect(harness.toast.show).not.toHaveBeenCalledWith(
        PROJECT_VERSION_ALREADY_EXISTS_MESSAGE,
        expect.anything(),
      );
      expect(harness.toast.show).toHaveBeenCalledWith(
        code === 'RULESET_VERSION_UNAVAILABLE'
          ? PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE
          : expect.stringContaining('draft is preserved'),
        { variant: 'danger' },
      );
      expect(harness.applySaved).not.toHaveBeenCalled();
      expect(harness.session.get(PROJECT_ID)?.exportYaml).toBe(MINIMAL_YAML);
      harness.saveSpec.mockImplementation((_id: string, content: string) =>
        of({ format: 'yaml' as const, content }),
      );
      harness.host.enqueue();
      expect(harness.applySaved).toHaveBeenCalledOnce();
      harness.destroy();
    },
  );

  it('chains afterPersist and applies the chained result', () => {
    const afterPersist = vi.fn((saved) => of({ ...saved, yaml: `${saved.yaml}\n` }));
    const harness = createHarness({ afterPersist });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);

    harness.host.enqueue();

    expect(afterPersist).toHaveBeenCalledTimes(1);
    expect(harness.applySaved).toHaveBeenCalledWith(
      expect.objectContaining({ yaml: expect.stringContaining('title: rere') }),
    );
    harness.destroy();
  });

  it('toasts when afterPersist fails and does not mark yaml persisted', () => {
    const afterPersist = vi.fn(
      (_saved: ProjectSpecPersistSaved): Observable<ProjectSpecPersistSaved> =>
        throwError(() => new Error('title patch failed')),
    );
    const harness = createHarness({ afterPersist });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);

    harness.host.enqueue();

    expect(harness.toast.show).toHaveBeenCalled();
    expect(harness.applySaved).not.toHaveBeenCalled();

    afterPersist.mockImplementation((saved) => of(saved));
    harness.host.enqueue();
    expect(harness.applySaved).toHaveBeenCalledTimes(1);
    harness.destroy();
  });

  it('does not persist when the project is gone', () => {
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);
    harness.setProject(null);

    harness.host.enqueue();

    expect(harness.saveSpec).not.toHaveBeenCalled();
    harness.destroy();
  });

  it('debounces autosave and skips identical yaml', async () => {
    vi.useFakeTimers();
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);

    const source = new Subject<number>();
    harness.host.bindAutosave(source);

    source.next(1);
    await vi.advanceTimersByTimeAsync(PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS - 1);
    expect(harness.saveSpec).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);

    source.next(2);
    await vi.advanceTimersByTimeAsync(PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS);
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    harness.destroy();
  });

  it('skips autosave while canAutosave is false then persists when enabled', async () => {
    vi.useFakeTimers();
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);

    const source = new Subject<number>();
    let canAutosave = false;
    harness.host.bindAutosave(source, { canAutosave: () => canAutosave });

    source.next(1);
    await vi.advanceTimersByTimeAsync(PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS);
    expect(harness.saveSpec).not.toHaveBeenCalled();

    canAutosave = true;
    source.next(2);
    await vi.advanceTimersByTimeAsync(PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS);
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    harness.destroy();
  });

  it('skips autosave while extraFilter is false then persists on a later yaml change', async () => {
    vi.useFakeTimers();
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);

    const source = new Subject<number>();
    let extraFilter = false;
    harness.host.bindAutosave(source, { extraFilter: () => extraFilter });

    source.next(1);
    await vi.advanceTimersByTimeAsync(PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS);
    expect(harness.saveSpec).not.toHaveBeenCalled();

    extraFilter = true;
    applyFormExport(
      harness.session,
      PROJECT_ID,
      MINIMAL_YAML.replace('title: rere', 'title: After filter'),
      MINIMAL_YAML.replace('title: rere', 'title: After filter'),
    );
    source.next(2);
    await vi.advanceTimersByTimeAsync(PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS);
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    harness.destroy();
  });

  it('warns on unload while dirty, in-flight, and not while loading or autosave-disabled', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    harness.host.bindUnloadGuard();

    const handler = add.mock.calls.find((call) => call[0] === 'beforeunload')?.[1] as
      | ((event: BeforeUnloadEvent) => void)
      | undefined;
    expect(handler).toBeTypeOf('function');

    const fire = () => {
      const preventDefault = vi.fn();
      const event = { preventDefault, returnValue: undefined } as unknown as BeforeUnloadEvent;
      handler?.(event);
      return { preventDefault, event };
    };

    expect(fire().preventDefault).not.toHaveBeenCalled();

    applyFormExport(
      harness.session,
      PROJECT_ID,
      MINIMAL_YAML.replace('title: rere', 'title: Dirty'),
      MINIMAL_YAML.replace('title: rere', 'title: Dirty'),
    );
    expect(fire().preventDefault).toHaveBeenCalled();

    add.mockRestore();
    harness.destroy();
  });

  it('warns on unload while a persist is in flight even if yaml later matches', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);

    const gate = new Subject<void>();
    harness.saveSpec.mockImplementation((_id: string, content: string) =>
      gate.pipe(
        take(1),
        map(() => ({ format: 'yaml' as const, content })),
      ),
    );
    harness.host.bindUnloadGuard();
    harness.host.enqueue();

    const handler = add.mock.calls.find((call) => call[0] === 'beforeunload')?.[1] as
      | ((event: BeforeUnloadEvent) => void)
      | undefined;
    const preventDefault = vi.fn();
    handler?.({ preventDefault, returnValue: undefined } as unknown as BeforeUnloadEvent);
    expect(preventDefault).toHaveBeenCalled();

    gate.next();
    gate.complete();
    add.mockRestore();
    harness.destroy();
  });

  it('does not warn on unload while loading or when autosave is off', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const loadingHarness = createHarness({ isLoading: () => true });
    applyCodeEditorYaml(loadingHarness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);
    loadingHarness.host.bindUnloadGuard();
    const loadingHandler = add.mock.calls.find((call) => call[0] === 'beforeunload')?.[1] as
      | ((event: BeforeUnloadEvent) => void)
      | undefined;
    const loadingPrevent = vi.fn();
    loadingHandler?.({
      preventDefault: loadingPrevent,
      returnValue: undefined,
    } as unknown as BeforeUnloadEvent);
    expect(loadingPrevent).not.toHaveBeenCalled();
    loadingHarness.destroy();
    add.mockClear();

    const disabledHarness = createHarness({ isAutoSaveEnabled: () => false });
    applyCodeEditorYaml(disabledHarness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);
    disabledHarness.host.bindUnloadGuard();
    const disabledHandler = add.mock.calls.find((call) => call[0] === 'beforeunload')?.[1] as
      | ((event: BeforeUnloadEvent) => void)
      | undefined;
    const disabledPrevent = vi.fn();
    disabledHandler?.({
      preventDefault: disabledPrevent,
      returnValue: undefined,
    } as unknown as BeforeUnloadEvent);
    expect(disabledPrevent).not.toHaveBeenCalled();
    disabledHarness.destroy();
    add.mockRestore();
  });

  it('does not apply an old acknowledgement over edits made while saving', () => {
    const harness = createHarness();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML, STUBBY_DUMP);
    const gate = new Subject<void>();
    harness.saveSpec.mockImplementation((_id: string, content: string) =>
      gate.pipe(
        take(1),
        map(() => ({ format: 'yaml' as const, content })),
      ),
    );
    harness.host.enqueue();
    applyCodeEditorYaml(harness.session, PROJECT_ID, PASTED_YAML + '\n# newer edit', STUBBY_DUMP);
    gate.next();
    gate.complete();
    expect(harness.applySaved).not.toHaveBeenCalled();
    harness.destroy();
  });
});

const COALESCING = { quietMs: PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS, maxWaitMs: 2500 };
const changedYaml = (title: string) => MINIMAL_YAML.replace('title: rere', `title: ${title}`);

describe('shared coalesced Modeling persistence', () => {
  afterEach(() => vi.useRealTimers());

  it('coalesces mixed form/drop notifications and persists exactly the latest draft', async () => {
    vi.useFakeTimers();
    const harness = createHarness({ coalesce: COALESCING });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    const changes = new Subject<number>();
    harness.host.bindAutosave(changes);
    for (let index = 0; index < 100; index++) {
      const yaml = changedYaml(`Customer ${index}`);
      applyCodeEditorYaml(harness.session, PROJECT_ID, yaml, yaml);
      changes.next(index);
      if (index % 2 === 0) harness.host.enqueue();
      await vi.advanceTimersByTimeAsync(10);
    }
    expect(harness.saveSpec).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(COALESCING.quietMs);
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    expect(harness.saveSpec.mock.calls[0]?.[1]).toBe(changedYaml('Customer 99'));
    harness.destroy();
  });

  it('does not postpone continuous ordinary edits beyond the configured scheduling bound', async () => {
    vi.useFakeTimers();
    const harness = createHarness({ coalesce: COALESCING });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    const edits = new Subject<number>();
    harness.host.bindAutosave(edits);
    for (let index = 0; index < 50; index++) {
      const yaml = changedYaml(`Continuous ${index}`);
      applyCodeEditorYaml(harness.session, PROJECT_ID, yaml, yaml);
      edits.next(index);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(harness.saveSpec).toHaveBeenCalledTimes(2);
    expect(harness.saveSpec.mock.calls[1]?.[1]).toBe(changedYaml('Continuous 49'));
    harness.destroy();
  });

  it('warns instead of trapping navigation indefinitely when the in-flight request stalls', async () => {
    vi.useFakeTimers();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const harness = createHarness({ coalesce: COALESCING });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    const yaml = changedYaml('Stalled request');
    applyCodeEditorYaml(harness.session, PROJECT_ID, yaml, yaml);
    harness.saveSpec.mockReturnValue(new Subject());
    const leaving = harness.host.canLeave();
    await vi.advanceTimersByTimeAsync(10000);
    expect(await leaving).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();
    expect(harness.session.get(PROJECT_ID)?.exportYaml).toBe(yaml);
    confirm.mockRestore();
    harness.destroy();
  });

  it('skips an inverse restoring the acknowledged bytes before any request starts', async () => {
    vi.useFakeTimers();
    const harness = createHarness({ coalesce: COALESCING });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    const changed = changedYaml('Temporary');
    applyCodeEditorYaml(harness.session, PROJECT_ID, changed, changed);
    harness.host.enqueue();
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.enqueue();
    await vi.advanceTimersByTimeAsync(COALESCING.maxWaitMs);
    expect(harness.saveSpec).not.toHaveBeenCalled();
    harness.destroy();
  });

  it('persists the inverse after an in-flight save and fences its old acknowledgement', async () => {
    vi.useFakeTimers();
    const harness = createHarness({ coalesce: COALESCING });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    const gate = new Subject<void>();
    harness.saveSpec.mockImplementationOnce((_id, content) =>
      gate.pipe(map(() => ({ format: 'yaml' as const, content }))),
    );
    const changes = new Subject<number>();
    harness.host.bindAutosave(changes);
    const changed = changedYaml('In flight');
    applyCodeEditorYaml(harness.session, PROJECT_ID, changed, changed);
    changes.next(1);
    await vi.advanceTimersByTimeAsync(COALESCING.quietMs);
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    changes.next(2);
    await vi.advanceTimersByTimeAsync(COALESCING.quietMs);
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    gate.next();
    gate.complete();
    expect(harness.saveSpec).toHaveBeenCalledTimes(2);
    expect(harness.saveSpec.mock.calls[1]?.[1]).toBe(MINIMAL_YAML);
    expect(harness.applySaved).toHaveBeenCalledTimes(1);
    expect(harness.session.get(PROJECT_ID)?.exportYaml).toBe(MINIMAL_YAML);
    harness.destroy();
  });

  it('flushes before navigation and stays mounted until the existing queue finishes', async () => {
    const harness = createHarness({ coalesce: COALESCING });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    const gate = new Subject<void>();
    harness.saveSpec.mockImplementation((_id, content) =>
      gate.pipe(map(() => ({ format: 'yaml' as const, content }))),
    );
    const changed = changedYaml('Leaving');
    applyCodeEditorYaml(harness.session, PROJECT_ID, changed, changed);
    harness.host.enqueue();
    let left = false;
    const navigation = harness.host.canLeave().then((value) => {
      left = value;
    });
    expect(harness.saveSpec).toHaveBeenCalledTimes(1);
    expect(left).toBe(false);
    gate.next();
    gate.complete();
    await navigation;
    expect(left).toBe(true);
    harness.destroy();
  });

  it.each([0, 412])('keeps the draft and asks before leaving after failure %i', async (status) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const harness = createHarness({ coalesce: COALESCING });
    applyCodeEditorYaml(harness.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    harness.host.markHydrated();
    const changed = changedYaml('Unsaved');
    applyCodeEditorYaml(harness.session, PROJECT_ID, changed, changed);
    harness.saveSpec.mockReturnValue(throwError(() => ({ status })));
    harness.host.enqueue();
    expect(await harness.host.canLeave()).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();
    expect(harness.session.get(PROJECT_ID)?.exportYaml).toBe(changed);
    expect(harness.session.getAcknowledgedYaml(PROJECT_ID)).toBe(MINIMAL_YAML);
    confirm.mockRestore();
    harness.destroy();
  });

  it('retains the unsaved draft and baseline across page teardown and recreation', async () => {
    vi.useFakeTimers();
    const first = createHarness({ coalesce: COALESCING });
    applyCodeEditorYaml(first.session, PROJECT_ID, MINIMAL_YAML, MINIMAL_YAML);
    first.host.markHydrated();
    const changed = changedYaml('Retained draft');
    applyCodeEditorYaml(first.session, PROJECT_ID, changed, changed);
    first.host.enqueue();
    first.destroy();
    await vi.advanceTimersByTimeAsync(COALESCING.maxWaitMs);
    expect(first.saveSpec).not.toHaveBeenCalled();
    const second = createHarness({ coalesce: COALESCING, session: first.session });
    second.host.markHydrated();
    await vi.advanceTimersByTimeAsync(COALESCING.quietMs);
    expect(second.saveSpec).toHaveBeenCalledTimes(1);
    expect(second.saveSpec.mock.calls[0]?.[1]).toBe(changed);
    second.destroy();
  });
});

describe('delayed acknowledgements across editor modes', () => {
  it.each(['form', 'yaml'])('does not reapply a delayed %s capture to a newer session', (first) => {
    const h = createHarness();
    const gate = new Subject<void>();
    h.saveSpec.mockImplementationOnce((_id, content) =>
      gate.pipe(
        take(1),
        map(() => ({ format: 'yaml' as const, content })),
      ),
    );
    const block = 'x-apiora-needs: {whos: Reviewers}\n';
    const edit = MINIMAL_YAML.replace('rere', 'Invoices');
    const form = (source: string) => applyFormExport(h.session, PROJECT_ID, source, source + block);
    if (first === 'form') form(MINIMAL_YAML);
    else applyCodeEditorYaml(h.session, PROJECT_ID, edit);
    h.host.enqueue();
    expect(h.saveSpec).toHaveBeenCalledTimes(1);
    if (first === 'form') applyCodeEditorYaml(h.session, PROJECT_ID, edit);
    else form(edit);
    h.host.enqueue();
    expect(h.saveSpec).toHaveBeenCalledTimes(1);
    gate.next();
    gate.complete();
    expect(h.saveSpec).toHaveBeenCalledTimes(2);
    expect(h.applySaved).toHaveBeenCalledTimes(1);
    expect(h.session.getAcknowledgedYaml(PROJECT_ID)).toBe(edit + block);
    expect(h.session.get(PROJECT_ID)?.persistedYaml).toBe(edit + block);
    h.destroy();
  });
});
