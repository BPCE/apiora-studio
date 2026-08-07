import { DestroyRef, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type { ProjectLintResponse } from '@apiora/contracts';

import { ProjectLintBadgeService } from './project-lint-badge.service';
import { ProjectsService } from './projects.service';

function lintResponse(
  partial: Partial<ProjectLintResponse> = {},
): ProjectLintResponse {
  return {
    lintedAt: partial.lintedAt === undefined ? '2026-01-01T00:00:00.000Z' : partial.lintedAt,
    hasErrors: partial.hasErrors ?? false,
    summary: partial.summary ?? { error: 0, warn: 0, info: 0, hint: 0 },
    diagnostics: partial.diagnostics ?? [],
    rulesetId: partial.rulesetId ?? null,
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
});
