import { randomUUID } from 'node:crypto';

import { DestroyRef, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type { ProjectLintResponse, ProjectLintDiagnosticResponse } from '@apiora/contracts';

import { ProjectLintBadgeService } from './project-lint-badge.service';
import { ProjectsService } from './projects.service';

const PUBLISHED_LINT_JOB_ID = randomUUID();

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
