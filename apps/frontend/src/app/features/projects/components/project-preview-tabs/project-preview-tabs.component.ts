import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { SpinnerComponent } from '@apiora/angular-ui';

import { ProjectLintBadgeService } from '../../services/project-lint-badge.service';
import {
  canDisplayProjectLint,
  isProjectLintPending,
  projectLintStatusMessage,
} from '../../utils/lint/core/project-lint-display.util';

type PreviewTab = 'swagger' | 'guidelines' | 'linter';

@Component({
  selector: 'app-project-preview-tabs',
  standalone: true,
  imports: [SpinnerComponent],
  templateUrl: './project-preview-tabs.component.html',
  styleUrl: './project-preview-tabs.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectPreviewTabsComponent {
  private readonly badge = inject(ProjectLintBadgeService);
  readonly projectId = input.required<string>();
  readonly active = input<PreviewTab>('swagger');
  readonly activeChange = output<PreviewTab>();
  protected readonly lint = computed(() => this.badge.responseFor(this.projectId()));
  protected readonly pending = computed(() => {
    const lint = this.lint();
    return !!lint && isProjectLintPending(lint);
  });
  protected readonly count = computed(() => {
    const lint = this.lint();
    return lint && canDisplayProjectLint(lint) ? lint.total : 0;
  });
  protected readonly error = computed(() => {
    const lint = this.lint();
    return (
      !!lint &&
      !this.pending() &&
      (['failed', 'degraded', 'superseded'].includes(lint.status ?? '') || !!lint.stale)
    );
  });
  protected readonly message = computed(() => {
    const lint = this.lint();
    return lint ? projectLintStatusMessage(lint) : '';
  });
}
