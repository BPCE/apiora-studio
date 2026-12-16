import { randomUUID } from 'node:crypto';

import { DestroyRef, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type { ProjectLintResponse, ProjectLintDiagnosticResponse } from '@apiora/contracts';

import { ProjectLintBadgeService } from './project-lint-badge.service';
import { ProjectsService } from './projects.service';

const PUBLISHED_LINT_JOB_ID = randomUUID();
const INDICATOR_PROJECT_ID = randomUUID();
const NEXT_INDICATOR_PROJECT_ID = randomUUID();

function lintResponse(
  partial: Partial<ProjectLintResponse> & { diagnostics?: ProjectLintDiagnosticResponse[] } = {},
): ProjectLintResponse {
  const { diagnostics, ...metadata } = partial;
  return {
    publicationId: PUBLISHED_LINT_JOB_ID,
    requestedJobId: null,
    requestedGeneration: '1',
    total: diagnostics?.length ?? 0,
    lintedAt: partial.lintedAt === undefined ? '2026-01-01T00:00:00.000Z' : partial.lintedAt,
    hasErrors: partial.hasErrors ?? false,
    summary: partial.summary ?? { error: 0, warn: 0, info: 0, hint: 0 },
    rulesetId: partial.rulesetId ?? null,
    ...metadata,
  };
}

describe('ProjectLintBadgeService', () => {
  it('sets issue count from getLint', () => {
    const getLint = vi.fn().mockReturnValue(
      of(
        lintResponse({
          diagnostics: [
            {
              code: 'a',
              message: 'm',
              severity: 'error',
              path: '',
            },
            {
              code: 'b',
              message: 'm2',
              severity: 'warn',
              path: '',
            },
          ],
        }),
      ),
    );

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ProjectLintBadgeService,
        { provide: ProjectsService, useValue: { getLint } },
      ],
    });

    const service = TestBed.inject(ProjectLintBadgeService);
    const destroyRef = TestBed.inject(DestroyRef);
    service.refresh('p1', destroyRef);

    expect(service.issueCount()).toBe(2);
    expect(getLint).toHaveBeenCalledWith('p1');
  });

  it('clears count and ignores late responses after clear', () => {
    const getLint = vi.fn().mockReturnValue(
      of(
        lintResponse({
          diagnostics: [
            {
              code: 'a',
              message: 'm',
              severity: 'error',
              path: '',
            },
          ],
        }),
      ),
    );

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ProjectLintBadgeService,
        { provide: ProjectsService, useValue: { getLint } },
      ],
    });

    const service = TestBed.inject(ProjectLintBadgeService);
    const destroyRef = TestBed.inject(DestroyRef);
    service.refresh('p1', destroyRef);
    expect(service.issueCount()).toBe(1);

    service.clear();
    expect(service.issueCount()).toBe(0);
  });

  it('sets zero when getLint fails', () => {
    const getLint = vi.fn().mockReturnValue(throwError(() => new Error('boom')));

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ProjectLintBadgeService,
        { provide: ProjectsService, useValue: { getLint } },
      ],
    });

    const service = TestBed.inject(ProjectLintBadgeService);
    service.setCount(9);
    service.refresh('p1', TestBed.inject(DestroyRef));
    expect(service.issueCount()).toBe(0);
  });
  it('hides old counts immediately on refresh and rejects late responses', () => {
    const old = new Subject<ProjectLintResponse>();
    const current = new Subject<ProjectLintResponse>();
    const getLint = vi.fn().mockReturnValueOnce(old).mockReturnValueOnce(current);
    TestBed.configureTestingModule({
      providers: [ProjectLintBadgeService, { provide: ProjectsService, useValue: { getLint } }],
    });
    const service = TestBed.inject(ProjectLintBadgeService);
    const destroyRef = TestBed.inject(DestroyRef);
    service.setCount(12);
    service.refresh('p1', destroyRef);
    expect(service.issueCount()).toBe(0);
    service.refresh('p1', destroyRef);
    old.next(
      lintResponse({ diagnostics: [{ code: 'old', message: 'old', severity: 'error', path: '' }] }),
    );
    expect(service.issueCount()).toBe(0);
    current.next(
      lintResponse({
        status: 'succeeded',
        diagnostics: [{ code: 'new', message: 'new', severity: 'warn', path: '' }],
      }),
    );
    expect(service.issueCount()).toBe(1);
  });

  for (const status of ['failed', 'degraded', 'superseded'] as const) {
    it(`hides historical counts for ${status}`, () => {
      const getLint = vi.fn(() =>
        of(
          lintResponse({
            status,
            diagnostics: [{ code: 'old', message: 'old', severity: 'error', path: '' }],
          }),
        ),
      );
      TestBed.configureTestingModule({
        providers: [ProjectLintBadgeService, { provide: ProjectsService, useValue: { getLint } }],
      });
      const service = TestBed.inject(ProjectLintBadgeService);
      service.refresh('p1', TestBed.inject(DestroyRef));
      expect(service.issueCount()).toBe(0);
    });
  }
});

describe('shared lint metadata for tab indicators', () => {
  const PROJECT_ID = INDICATOR_PROJECT_ID;
  const NEXT_PROJECT_ID = NEXT_INDICATOR_PROJECT_ID;
  function setup() {
    const getLint = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ProjectLintBadgeService,
        { provide: ProjectsService, useValue: { getLint } },
      ],
    });
    return { badge: TestBed.inject(ProjectLintBadgeService), getLint };
  }
  it('uses actual requested states and hides stale diagnostics without making a request', () => {
    const { badge, getLint } = setup();
    badge.invalidate(PROJECT_ID);
    const epoch = badge.getGeneration();
    expect(
      badge.acceptResponse(
        PROJECT_ID,
        lintResponse({ status: 'queued', stale: true, total: 99, requestedGeneration: '5' }),
        epoch,
      ),
    ).toBe(true);
    expect(badge.responseFor(PROJECT_ID)?.status).toBe('queued');
    expect(badge.issueCount()).toBe(0);
    badge.acceptResponse(
      PROJECT_ID,
      lintResponse({ status: 'running', requestedGeneration: '5' }),
      epoch,
    );
    expect(badge.responseFor(PROJECT_ID)?.status).toBe('running');
    badge.acceptResponse(
      PROJECT_ID,
      lintResponse({
        status: 'succeeded',
        quality: 'complete',
        total: 7,
        requestedGeneration: '5',
      }),
      epoch,
    );
    expect(badge.issueCount()).toBe(7);
    expect(getLint).not.toHaveBeenCalled();
  });
  it('refuses older server generations and superseded frontend request epochs', () => {
    const { badge } = setup();
    badge.invalidate(PROJECT_ID);
    const oldEpoch = badge.getGeneration();
    badge.invalidate(PROJECT_ID);
    const epoch = badge.getGeneration();
    badge.acceptResponse(
      PROJECT_ID,
      lintResponse({ status: 'running', requestedGeneration: '8' }),
      epoch,
    );
    expect(
      badge.acceptResponse(
        PROJECT_ID,
        lintResponse({ status: 'succeeded', requestedGeneration: '9' }),
        oldEpoch,
      ),
    ).toBe(false);
    expect(
      badge.acceptResponse(
        PROJECT_ID,
        lintResponse({ status: 'succeeded', requestedGeneration: '7' }),
        epoch,
      ),
    ).toBe(false);
    expect(badge.responseFor(PROJECT_ID)?.status).toBe('running');
    badge.invalidate(NEXT_PROJECT_ID);
    expect(badge.responseFor(PROJECT_ID)).toBeNull();
    expect(badge.acceptResponse(PROJECT_ID, lintResponse(), epoch)).toBe(false);
    badge.clear();
    expect(badge.responseFor(NEXT_PROJECT_ID)).toBeNull();
  });
  it('stops pending presentation on a real HTTP failure through the existing refresh', () => {
    const { badge, getLint } = setup();
    getLint.mockReturnValue(throwError(() => new Error('Unavailable')));
    badge.refresh(PROJECT_ID, TestBed.inject(DestroyRef));
    expect(badge.responseFor(PROJECT_ID)?.status).toBe('failed');
    expect(getLint).toHaveBeenCalledTimes(1);
  });
});

it('keeps the existing poll alive when an older terminal server response follows a newer pending generation', async () => {
  vi.useFakeTimers();
  try {
    const projectId = INDICATOR_PROJECT_ID;
    const getLint = vi
      .fn()
      .mockReturnValueOnce(of(lintResponse({ status: 'queued', requestedGeneration: '2' })))
      .mockReturnValueOnce(
        of(lintResponse({ status: 'succeeded', requestedGeneration: '1', total: 99 })),
      )
      .mockReturnValueOnce(
        of(lintResponse({ status: 'succeeded', requestedGeneration: '2', total: 7 })),
      );
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ProjectLintBadgeService,
        { provide: ProjectsService, useValue: { getLint } },
      ],
    });
    const badge = TestBed.inject(ProjectLintBadgeService);
    badge.refresh(projectId, TestBed.inject(DestroyRef), true);
    await vi.advanceTimersByTimeAsync(500);
    expect(badge.responseFor(projectId)?.requestedGeneration).toBe('2');
    expect(badge.issueCount()).toBe(7);
    expect(getLint).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});

it('retains the real pending state across a same-project refresh while refusing the old response', () => {
  const projectId = INDICATOR_PROJECT_ID;
  const first = new Subject<ProjectLintResponse>();
  const latest = new Subject<ProjectLintResponse>();
  const getLint = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(latest);
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      ProjectLintBadgeService,
      { provide: ProjectsService, useValue: { getLint } },
    ],
  });
  const badge = TestBed.inject(ProjectLintBadgeService);
  const destroyRef = TestBed.inject(DestroyRef);
  badge.refresh(projectId, destroyRef);
  badge.acceptResponse(
    projectId,
    lintResponse({ status: 'running', requestedGeneration: '2' }),
    badge.getGeneration(),
  );
  badge.refresh(projectId, destroyRef);
  expect(badge.responseFor(projectId)?.status).toBe('running');
  first.next(lintResponse({ status: 'succeeded', requestedGeneration: '1', total: 99 }));
  expect(badge.responseFor(projectId)?.status).toBe('running');
  latest.next(lintResponse({ status: 'succeeded', requestedGeneration: '3', total: 7 }));
  expect(badge.issueCount()).toBe(7);
  first.complete();
  latest.complete();
  expect(getLint).toHaveBeenCalledTimes(2);
});
