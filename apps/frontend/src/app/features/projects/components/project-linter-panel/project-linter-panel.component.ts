import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProblemItemComponent, ProblemListComponent } from '@apiora/angular-ui';
import type { ProjectLintDiagnosticResponse, ProjectLintResponse } from '@apiora/contracts';
import { concatMap, from, interval, takeWhile, timer } from 'rxjs';

import { ProjectLintBadgeService } from '../../services/project-lint-badge.service';
import { ProjectLintNavigationService } from '../../services/project-lint-navigation.service';
import { ProjectsService } from '../../services/projects.service';
import { ProjectRulesetPickerComponent } from '../project-ruleset-picker/project-ruleset-picker.component';
import {
  canDisplayProjectLint,
  countLintIssues,
  isProjectLintPending,
  countLintIssuesBySeverity,
  lintDiagnosticKey,
  lintDiagnosticsMatch,
  LINTER_SEVERITY_FILTERS,
  lintSeverityToFilter,
  lintSeverityToProblemSeverity,
  PENDING_PROJECT_LINT_RESPONSE,
  projectLintStatusMessage,
  sortLintDiagnosticsByDefaultSeverity,
} from '../../utils/lint/core/project-lint-display.util';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { PROJECT_LINT_POLL_DELAYS_MS } from '../../utils/lint/core/project-lint-poll.const';
import {
  formatLintRunMeta,
  formatLintRunMetaTitle,
} from '../../utils/lint/core/project-lint-run-meta.util';

const LINT_ISSUES_BATCH_SIZE = 20;

@Component({
  selector: 'app-project-linter-panel',
  standalone: true,
  imports: [ProblemListComponent, ProblemItemComponent, ProjectRulesetPickerComponent],
  templateUrl: './project-linter-panel.component.html',
  styleUrl: './project-linter-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectLinterPanelComponent {
  private readonly projectsService = inject(ProjectsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lintNavigation = inject(ProjectLintNavigationService);
  private readonly lintBadge = inject(ProjectLintBadgeService);

  protected readonly highlightedLintDiagnostic = this.lintNavigation.highlightedDiagnostic;
  protected readonly lintDiagnosticsMatch = lintDiagnosticsMatch;

  readonly projectId = input.required<string>();
  readonly activeRulesetId = input<string | null>(null);
  /** Increment after each successful `saveSpec` to poll fresh Spectral results. */
  readonly refreshToken = input(0);

  readonly issueCountChange = output<number>();
  readonly diagnosticActivate = output<ProjectLintDiagnosticResponse>();
  readonly activeRulesetIdChange = output<string | null>();

  protected readonly lint = signal<ProjectLintResponse | null>(null);
  protected readonly lintWaitTimedOut = signal(false);
  protected readonly activeSeverityFilter = signal<LinterSeverityFilter | null>(null);
  protected readonly visibleCount = signal(LINT_ISSUES_BATCH_SIZE);
  protected readonly severityFilters = LINTER_SEVERITY_FILTERS;
  protected readonly nowMs = signal(Date.now());
  protected readonly lastRunDurationMs = signal<number | null>(null);
  protected readonly pendingElapsedSec = signal(0);
  private readonly pendingClockEpoch = signal(0);

  protected readonly severityCounts = computed(() => countLintIssuesBySeverity(this.diagnostics()));

  protected readonly lintMetaLabel = computed(() => {
    if (!this.hasCurrentResult()) {
      return '';
    }

    const lintedAt = this.lint()?.lintedAt;

    return formatLintRunMeta({
      lintedAt,
      durationMs: this.resolvedRunDurationMs(lintedAt),
      nowMs: this.nowMs(),
    });
  });

  protected readonly lintMetaTitle = computed(() => {
    if (!this.hasCurrentResult()) {
      return '';
    }

    const lintedAt = this.lint()?.lintedAt;

    return formatLintRunMetaTitle({
      lintedAt,
      durationMs: this.resolvedRunDurationMs(lintedAt),
    });
  });

  protected readonly displayedDiagnostics = computed(() => {
    const filter = this.activeSeverityFilter();
    const diagnostics = this.diagnostics().filter((diagnostic) =>
      filter ? lintSeverityToFilter(diagnostic.severity) === filter : true,
    );

    return sortLintDiagnosticsByDefaultSeverity(diagnostics);
  });

  protected readonly visibleDiagnostics = computed(() =>
    this.displayedDiagnostics().slice(0, this.visibleCount()),
  );

  protected readonly hasMoreDiagnostics = computed(
    () => this.visibleCount() < this.displayedDiagnostics().length,
  );

  private readonly listRef = viewChild<ElementRef<HTMLElement>>('listRef');
  private readonly loadMoreSentinelRef = viewChild<ElementRef<HTMLElement>>('loadMoreSentinel');

  private loadMoreObserver: IntersectionObserver | null = null;
  private pollGeneration = 0;
  private waitStartedAtMs: number | null = null;
  private measureWait = false;
  private lastSeenRefreshToken = -1;

  constructor() {
    // Minute-granularity labels; tick often enough to cross the boundary promptly.
    timer(0, 15_000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.hasCurrentResult()) {
          this.nowMs.set(Date.now());
        }
      });

    effect((onCleanup) => {
      this.pendingClockEpoch();

      if (!this.isLintPending()) {
        this.pendingElapsedSec.set(0);
        return;
      }

      const startedAtMs = Date.now();
      this.pendingElapsedSec.set(0);
      const sub = interval(1_000).subscribe(() => {
        this.pendingElapsedSec.set(Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)));
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect(() => {
      const projectId = this.projectId();
      const refreshToken = this.refreshToken();

      if (!projectId) {
        return;
      }

      const previousToken = this.lastSeenRefreshToken;
      this.lastSeenRefreshToken = refreshToken;

      // Remount with a leftover refreshToken must fetch, not invent a "save" wait.
      if (previousToken < 0) {
        this.fetchLint(projectId);
        return;
      }

      if (refreshToken !== previousToken) {
        this.refreshLintAfterSave(projectId);
      }
    });

    effect(() => {
      this.displayedDiagnostics();
      this.visibleCount.set(LINT_ISSUES_BATCH_SIZE);
    });

    effect(() => {
      this.displayedDiagnostics();
      this.visibleCount();
      this.hasMoreDiagnostics();
      queueMicrotask(() => {
        this.syncLoadMoreObserver();
        this.fillUntilScrollable();
      });
    });

    this.destroyRef.onDestroy(() => {
      this.loadMoreObserver?.disconnect();
      this.loadMoreObserver = null;
    });

    effect(() => {
      const highlighted = this.highlightedLintDiagnostic();

      if (!highlighted) {
        return;
      }

      this.ensureHighlightedVisible(highlighted);

      queueMicrotask(() => {
        document
          .querySelector('.apiora-problem-item--highlighted')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    });
  }

  protected diagnostics(): ProjectLintDiagnosticResponse[] {
    const lint = this.lint();
    return lint && canDisplayProjectLint(lint) ? lint.diagnostics : [];
  }

  protected readonly isLintPending = computed(() => {
    const lint = this.lint();
    return Boolean(lint && isProjectLintPending(lint) && !this.lintWaitTimedOut());
  });

  protected readonly hasCurrentResult = computed(() => {
    const lint = this.lint();
    return Boolean(lint && canDisplayProjectLint(lint));
  });

  protected emptyMessage(): string {
    const lint = this.lint();
    if (!lint) return '';

    if (this.lintWaitTimedOut())
      return 'Analysis is taking longer than expected. Refresh to check its status.';

    if (lint.status === 'idle') return 'No analysis has been requested yet.';
    if (!canDisplayProjectLint(lint)) return projectLintStatusMessage(lint);
    return lint.diagnostics.length === 0 ? 'No Spectral issues found.' : '';
  }

  protected pendingStatusLabel(): string {
    const phase =
      this.lint()?.status === 'running' ? 'Analysis in progress' : 'Analysis queued';
    return `${phase} · ${this.pendingElapsedSec()} s`;
  }

  protected problemMeta(diagnostic: ProjectLintDiagnosticResponse): string {
    if (!diagnostic.path) {
      return diagnostic.code;
    }

    return `${diagnostic.code} · ${diagnostic.path}`;
  }

  protected problemMetaTitle(diagnostic: ProjectLintDiagnosticResponse): string {
    return diagnostic.path || diagnostic.code;
  }

  protected problemSeverity(
    diagnostic: ProjectLintDiagnosticResponse,
  ): ReturnType<typeof lintSeverityToProblemSeverity> {
    return lintSeverityToProblemSeverity(diagnostic.severity);
  }

  protected toggleSeverityFilter(severity: LinterSeverityFilter): void {
    this.activeSeverityFilter.update((current) => (current === severity ? null : severity));
    this.visibleCount.set(LINT_ISSUES_BATCH_SIZE);
  }

  protected severityFilterLabel(severity: LinterSeverityFilter): string {
    if (severity === 'error') {
      return 'Filter errors';
    }

    if (severity === 'warn') {
      return 'Filter warnings';
    }

    return 'Filter info';
  }

  protected severityFilterTitle(severity: LinterSeverityFilter): string {
    if (severity === 'error') {
      return 'Errors';
    }

    if (severity === 'warn') {
      return 'Warnings';
    }

    return 'Info';
  }

  protected onDiagnosticActivate(diagnostic: ProjectLintDiagnosticResponse): void {
    this.diagnosticActivate.emit(diagnostic);
  }

  /** Ruleset switch invalidates prior Spectral results — clear UI until the new run lands. */
  protected onActiveRulesetIdChange(nextId: string | null): void {
    this.clearPendingLint();
    this.activeRulesetIdChange.emit(nextId);
  }

  protected diagnosticTrackKey(diagnostic: ProjectLintDiagnosticResponse): string {
    return lintDiagnosticKey(diagnostic);
  }

  private loadMoreDiagnostics(): void {
    if (!this.hasMoreDiagnostics()) {
      return;
    }

    const total = this.displayedDiagnostics().length;
    this.visibleCount.update((count) => Math.min(count + LINT_ISSUES_BATCH_SIZE, total));
  }

  private fillUntilScrollable(): void {
    const list = this.listRef()?.nativeElement;

    if (!list || !this.hasMoreDiagnostics()) {
      return;
    }

    if (list.scrollHeight <= list.clientHeight + 1) {
      this.loadMoreDiagnostics();
      queueMicrotask(() => this.fillUntilScrollable());
    }
  }

  private syncLoadMoreObserver(): void {
    this.loadMoreObserver?.disconnect();
    this.loadMoreObserver = null;

    const root = this.listRef()?.nativeElement;
    const sentinel = this.loadMoreSentinelRef()?.nativeElement;

    if (!root || !sentinel || !this.hasMoreDiagnostics()) {
      return;
    }

    this.loadMoreObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.loadMoreDiagnostics();
        }
      },
      { root, threshold: 0 },
    );
    this.loadMoreObserver.observe(sentinel);
  }

  private ensureHighlightedVisible(
    highlighted: Pick<ProjectLintDiagnosticResponse, 'code' | 'path' | 'message'>,
  ): void {
    const diagnostics = this.displayedDiagnostics();
    const index = diagnostics.findIndex((entry) => lintDiagnosticsMatch(entry, highlighted));

    if (index < 0 || index < this.visibleCount()) {
      return;
    }

    const nextCount = Math.min(
      Math.ceil((index + 1) / LINT_ISSUES_BATCH_SIZE) * LINT_ISSUES_BATCH_SIZE,
      diagnostics.length,
    );
    this.visibleCount.set(nextCount);
  }

  protected clearPendingLint(): void {
    this.pollGeneration++;
    this.lintWaitTimedOut.set(false);
    this.waitStartedAtMs = null;
    this.measureWait = false;
    this.lastRunDurationMs.set(null);
    this.lint.set(PENDING_PROJECT_LINT_RESPONSE);
    this.lintBadge.setCount(0);
    this.issueCountChange.emit(0);
    this.pendingClockEpoch.update((epoch) => epoch + 1);
  }

  private resolvedRunDurationMs(lintedAt: string | null | undefined): number | null {
    return this.lastRunDurationMs() ?? this.lintBadge.runDurationMs(this.projectId(), lintedAt);
  }

  private fetchLint(projectId: string): void {
    this.clearPendingLint();
    const generation = this.pollGeneration;
    this.projectsService
      .getLint(projectId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (generation !== this.pollGeneration) return;
          this.applyLint(response);

          if (isProjectLintPending(response)) {
            this.measureWait = true;
            this.pollLintUntilReady(projectId);
          }
        },
        error: () => {
          if (generation === this.pollGeneration) this.showLintFailure();
        },
      });
  }

  private refreshLintAfterSave(projectId: string): void {
    this.clearPendingLint();
    this.measureWait = true;
    this.waitStartedAtMs = Date.now();
    this.pollLintUntilReady(projectId);
  }

  private pollLintUntilReady(projectId: string): void {
    const generation = ++this.pollGeneration;

    if (this.measureWait && this.waitStartedAtMs == null) {
      this.waitStartedAtMs = Date.now();
    }

    from(PROJECT_LINT_POLL_DELAYS_MS)
      .pipe(
        concatMap((delayMs) =>
          timer(delayMs).pipe(concatMap(() => this.projectsService.getLint(projectId))),
        ),
        takeWhile((response) => {
          if (generation !== this.pollGeneration) {
            return false;
          }

          this.applyLint(response);
          return isProjectLintPending(response);
        }, true),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        error: () => {
          if (generation === this.pollGeneration) this.showLintFailure();
        },
        complete: () => {
          if (generation !== this.pollGeneration) {
            return;
          }

          const lint = this.lint();

          if (lint && isProjectLintPending(lint)) {
            this.lintWaitTimedOut.set(true);
          }
        },
      });
  }

  private applyLint(response: ProjectLintResponse): void {
    if (response.lintedAt) {
      this.lintWaitTimedOut.set(false);
    }

    if (isProjectLintPending(response) && this.measureWait && this.waitStartedAtMs == null) {
      this.waitStartedAtMs = Date.now();
    }

    if (
      canDisplayProjectLint(response) &&
      this.measureWait &&
      this.waitStartedAtMs != null &&
      response.lintedAt
    ) {
      const durationMs = Math.max(0, Date.now() - this.waitStartedAtMs);
      this.lastRunDurationMs.set(durationMs);
      this.lintBadge.setRunMeta(this.projectId(), response.lintedAt, durationMs);
      this.waitStartedAtMs = null;
      this.measureWait = false;
    }

    this.lint.set(response);
    this.nowMs.set(Date.now());
    const count = countLintIssues(this.diagnostics());
    this.lintBadge.setCount(count);
    this.issueCountChange.emit(count);
  }

  protected showLintFailure(): void {
    this.pollGeneration++;
    this.lintWaitTimedOut.set(false);
    this.applyLint({ ...PENDING_PROJECT_LINT_RESPONSE, status: 'failed', quality: 'failed' });
  }
}
