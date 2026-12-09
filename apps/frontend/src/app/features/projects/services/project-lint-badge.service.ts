import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { ProjectLintResponse } from '@apiora/contracts';
import { catchError, concatMap, from, of, takeWhile, timer } from 'rxjs';

import {
  canDisplayProjectLint,
  PENDING_PROJECT_LINT_RESPONSE,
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
  private readonly responseSig = signal<ProjectLintResponse | null>(null);
  private readonly runMetaSig = signal<LintRunMeta | null>(null);
  private pollGeneration = 0;
  private activeProjectId: string | null = null;
  private pageOwner: DestroyRef | null = null;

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

  tracksProject(projectId: string): boolean {
    return this.activeProjectId === projectId && !!this.pageOwner && !this.pageOwner.destroyed;
  }

  responseFor(projectId: string): ProjectLintResponse | null {
    const response = this.responseSig();
    return this.activeProjectId === projectId ? response : null;
  }

  getGeneration(): number {
    return this.pollGeneration;
  }

  acceptResponse(projectId: string, response: ProjectLintResponse, generation: number): boolean {
    if (!this.isCurrent(generation, projectId)) return false;
    const previous = this.responseSig();
    if (previous && BigInt(response.requestedGeneration) < BigInt(previous.requestedGeneration))
      return false;
    this.responseSig.set(response);
    this.issueCountSig.set(canDisplayProjectLint(response) ? response.total : 0);
    return true;
  }

  invalidate(projectId?: string): void {
    this.pollGeneration += 1;
    this.activeProjectId = projectId ?? null;
    this.responseSig.set(null);
    this.issueCountSig.set(0);
  }

  clear(): void {
    this.pageOwner = null;
    this.invalidate();
    this.runMetaSig.set(null);
  }

  /**
   * Fetch lint issue count for the badge.
   * When results are not ready yet (`lintedAt` null), polls the same schedule as the panel.
   */
  refresh(projectId: string, destroyRef: DestroyRef, pollUntilReady = false): void {
    const previous = this.responseFor(projectId);
    const pending = previous && isProjectLintPending(previous) ? previous : null;
    this.issueCountSig.set(0);
    this.activeProjectId = projectId;
    if (this.pageOwner !== destroyRef) {
      this.pageOwner = destroyRef;
      destroyRef.onDestroy(() => {
        if (this.pageOwner !== destroyRef) return;
        this.pageOwner = null;
        this.invalidate();
      });
    }
    // Retain a known pending analysis while the refreshed real summary is in flight.
    this.responseSig.set(pending);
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
            this.applyFailure();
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
            this.applyFailure();
            return false;
          }

          this.applyResponse(response);
          const current = this.responseSig();
          return !!current && isProjectLintPending(current);
        }, true),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
  }

  private applyFailure(): void {
    this.applyResponse({
      ...(this.responseSig() ?? PENDING_PROJECT_LINT_RESPONSE),
      status: 'failed',
      quality: 'failed',
    });
  }

  private applyResponse(response: ProjectLintResponse): void {
    if (this.activeProjectId)
      this.acceptResponse(this.activeProjectId, response, this.pollGeneration);
  }

  private isCurrent(generation: number, projectId: string): boolean {
    return generation === this.pollGeneration && this.activeProjectId === projectId;
  }
}
