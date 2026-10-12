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
import {
  EmptyStateComponent,
  ProblemItemComponent,
  ProblemListComponent,
} from '@apiora/angular-ui';
import type { CheckProblem } from '@apiora/oas-diagnostics';

import {
  CHECK_PROBLEM_GROUPS,
  checkProblemMeta,
  checkProblemToUiSeverity,
  filterCheckProblems,
  groupCheckProblems,
  hasBlockingCheckProblems,
  type CheckProblemGroup,
} from '../../utils/oas-check-results.util';

const PROBLEMS_BATCH_SIZE = 40;

@Component({
  selector: 'app-oas-check-results',
  standalone: true,
  imports: [EmptyStateComponent, ProblemListComponent, ProblemItemComponent],
  templateUrl: './oas-check-results.component.html',
  styleUrl: './oas-check-results.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OasCheckResultsComponent {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly loadMoreSentinelRef =
    viewChild<ElementRef<HTMLElement>>('loadMoreSentinel');

  private loadMoreObserver: IntersectionObserver | null = null;

  readonly problems = input<CheckProblem[] | null>(null);
  readonly summary = input<{ error: number; warn: number; info: number } | null>(
    null,
  );
  readonly problemsTruncated = input(false);
  readonly severityFilter = input<CheckProblemGroup | null>(null);
  readonly loading = input(false);
  readonly loadingMessage = input('Spectral check is running. Results will appear shortly.');

  readonly problemActivate = output<CheckProblem>();

  protected readonly groups = CHECK_PROBLEM_GROUPS;
  protected readonly checkProblemMeta = checkProblemMeta;
  protected readonly checkProblemToUiSeverity = checkProblemToUiSeverity;
  protected readonly visibleCount = signal(PROBLEMS_BATCH_SIZE);

  protected readonly idle = computed(() => !this.loading() && this.problems() == null);

  protected readonly filteredProblems = computed(() => {
    const problems = this.problems();
    if (!problems) {
      return null;
    }
    return filterCheckProblems(problems, this.severityFilter());
  });

  protected readonly visibleProblems = computed(() => {
    const problems = this.filteredProblems();
    if (!problems) {
      return null;
    }
    return problems.slice(0, this.visibleCount());
  });

  protected readonly hasMoreProblems = computed(() => {
    const problems = this.filteredProblems();
    return Boolean(problems && problems.length > this.visibleCount());
  });

  protected readonly groupedTotals = computed(() => {
    const problems = this.filteredProblems();
    return problems ? groupCheckProblems(problems) : null;
  });

  protected readonly groupedVisible = computed(() => {
    const problems = this.visibleProblems();
    return problems ? groupCheckProblems(problems) : null;
  });

  protected readonly sectionCount = computed(() => {
    const summary = this.summary();
    const totals = this.groupedTotals();
    return (groupId: CheckProblemGroup): number => {
      if (this.problemsTruncated() && summary && this.severityFilter() == null) {
        return summary[groupId];
      }
      return totals?.[groupId].length ?? 0;
    };
  });

  protected readonly truncatedNotice = computed(() => {
    if (!this.problemsTruncated()) {
      return null;
    }
    const summary = this.summary();
    const problems = this.problems();
    if (!summary || !problems) {
      return null;
    }
    const total = summary.error + summary.warn + summary.info;
    return `Showing ${problems.length.toLocaleString()} of ${total.toLocaleString()} issues. Counts above stay complete.`;
  });

  protected readonly success = computed(() => {
    const problems = this.problems();
    return (
      problems != null &&
      this.severityFilter() == null &&
      !hasBlockingCheckProblems(problems) &&
      (this.summary()?.error ?? 0) === 0
    );
  });

  protected readonly filterEmpty = computed(() => {
    const problems = this.problems();
    const filtered = this.filteredProblems();
    return (
      problems != null &&
      problems.length > 0 &&
      this.severityFilter() != null &&
      (filtered?.length ?? 0) === 0
    );
  });

  constructor() {
    effect(() => {
      this.problems();
      this.severityFilter();
      this.visibleCount.set(PROBLEMS_BATCH_SIZE);
    });

    effect(() => {
      this.filteredProblems();
      this.visibleCount();
      this.hasMoreProblems();
      queueMicrotask(() => {
        this.syncLoadMoreObserver();
        this.fillUntilScrollable();
      });
    });

    this.destroyRef.onDestroy(() => {
      this.loadMoreObserver?.disconnect();
      this.loadMoreObserver = null;
    });
  }

  private loadMoreProblems(): void {
    const problems = this.filteredProblems();
    if (!problems || !this.hasMoreProblems()) {
      return;
    }
    this.visibleCount.update((count) => Math.min(count + PROBLEMS_BATCH_SIZE, problems.length));
  }

  private fillUntilScrollable(): void {
    const root = this.host.nativeElement;
    if (!this.hasMoreProblems()) {
      return;
    }

    if (root.scrollHeight <= root.clientHeight + 1) {
      this.loadMoreProblems();
      queueMicrotask(() => this.fillUntilScrollable());
    }
  }

  private syncLoadMoreObserver(): void {
    this.loadMoreObserver?.disconnect();
    this.loadMoreObserver = null;

    const root = this.host.nativeElement;
    const sentinel = this.loadMoreSentinelRef()?.nativeElement;
    if (!sentinel || !this.hasMoreProblems()) {
      return;
    }

    this.loadMoreObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.loadMoreProblems();
        }
      },
      { root, threshold: 0 },
    );
    this.loadMoreObserver.observe(sentinel);
  }
}
