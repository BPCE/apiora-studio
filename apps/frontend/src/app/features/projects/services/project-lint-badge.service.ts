import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { ProjectLintResponse } from '@apiora/contracts';
import { catchError, concatMap, from, of, takeWhile, timer } from 'rxjs';

import {
  canDisplayProjectLint,
  countLintIssues,
  isProjectLintPending,
} from '../utils/lint/core/project-lint-display.util';
import { PROJECT_LINT_POLL_DELAYS_MS } from '../utils/lint/core/project-lint-poll.const';
import { ProjectsService } from './projects.service';

/**
 * Keeps the aside Linter badge count fresh without mounting the full panel.
 * Cleared with the rest of project client state on logout / workspace switch.
 */
type LintRunMeta = {
  projectId: string;
  lintedAt: string;
  durationMs: number;
};

@Injectable({ providedIn: 'root' })
export class ProjectLintBadgeService {
  private readonly projectsService = inject(ProjectsService);
  private readonly issueCountSig = signal(0);
  private readonly runMetaSig = signal<LintRunMeta | null>(null);
  private pollGeneration = 0;
  private activeProjectId: string | null = null;

  readonly issueCount = this.issueCountSig.asReadonly();

  setCount(count: number): void {
    this.issueCountSig.set(count);
  }

  /** Remember measured runtime so remounted panels stay consistent. */
  setRunMeta(projectId: string, lintedAt: string, durationMs: number): void {
    this.runMetaSig.set({ projectId, lintedAt, durationMs });
  }

  runDurationMs(projectId: string, lintedAt: string | null | undefined): number | null {
    const meta = this.runMetaSig();

    if (!meta || !lintedAt || meta.projectId !== projectId || meta.lintedAt !== lintedAt) {
      return null;
    }

    return meta.durationMs;
  }

  clear(): void {
    this.pollGeneration += 1;
    this.activeProjectId = null;
    this.issueCountSig.set(0);
    this.runMetaSig.set(null);
  }

  /**
   * Fetch lint issue count for the badge.
   * When results are not ready yet (`lintedAt` null), polls the same schedule as the panel.
   */
  refresh(projectId: string, destroyRef: DestroyRef, pollUntilReady = false): void {
    this.issueCountSig.set(0);
    this.activeProjectId = projectId;
    const generation = ++this.pollGeneration;

    if (!pollUntilReady) {
      this.projectsService
        .getLint(projectId)
        .pipe(
          catchError(() => of(null)),
          takeUntilDestroyed(destroyRef),
        )
        .subscribe((response) => {
          if (!this.isCurrent(generation, projectId)) {
            return;
          }

          if (!response) {
            this.issueCountSig.set(0);
            return;
          }

          this.applyResponse(response);

          if (isProjectLintPending(response)) {
            this.pollUntilReady(projectId, destroyRef, generation);
          }
        });
      return;
    }

    this.pollUntilReady(projectId, destroyRef, generation);
  }

  private pollUntilReady(projectId: string, destroyRef: DestroyRef, generation: number): void {
    from(PROJECT_LINT_POLL_DELAYS_MS)
      .pipe(
        concatMap((delayMs) =>
          timer(delayMs).pipe(
            concatMap(() =>
              this.projectsService.getLint(projectId).pipe(catchError(() => of(null))),
            ),
          ),
        ),
        takeWhile((response) => {
          if (!this.isCurrent(generation, projectId)) {
            return false;
          }

          if (!response) {
            this.issueCountSig.set(0);
            return false;
          }

          this.applyResponse(response);
          return isProjectLintPending(response);
        }, true),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
  }

  private applyResponse(response: ProjectLintResponse): void {
    this.issueCountSig.set(
      canDisplayProjectLint(response) ? countLintIssues(response.diagnostics) : 0,
    );
  }

  private isCurrent(generation: number, projectId: string): boolean {
    return generation === this.pollGeneration && this.activeProjectId === projectId;
  }
}
