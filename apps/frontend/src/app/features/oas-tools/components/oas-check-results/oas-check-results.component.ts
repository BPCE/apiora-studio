import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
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

@Component({
  selector: 'app-oas-check-results',
  standalone: true,
  imports: [EmptyStateComponent, ProblemListComponent, ProblemItemComponent],
  templateUrl: './oas-check-results.component.html',
  styleUrl: './oas-check-results.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OasCheckResultsComponent {
  readonly problems = input<CheckProblem[] | null>(null);
  readonly severityFilter = input<CheckProblemGroup | null>(null);

  readonly problemActivate = output<CheckProblem>();

  protected readonly groups = CHECK_PROBLEM_GROUPS;
  protected readonly checkProblemMeta = checkProblemMeta;
  protected readonly checkProblemToUiSeverity = checkProblemToUiSeverity;

  protected readonly idle = computed(() => this.problems() == null);

  protected readonly filteredProblems = computed(() => {
    const problems = this.problems();
    if (!problems) {
      return null;
    }
    return filterCheckProblems(problems, this.severityFilter());
  });

  protected readonly grouped = computed(() => {
    const problems = this.filteredProblems();
    return problems ? groupCheckProblems(problems) : null;
  });

  protected readonly success = computed(() => {
    const problems = this.problems();
    return (
      problems != null &&
      this.severityFilter() == null &&
      !hasBlockingCheckProblems(problems)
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
}
