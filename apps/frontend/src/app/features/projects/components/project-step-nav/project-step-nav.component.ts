import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';

import type { ProjectStep } from '@apiora/contracts';
import { PROJECT_STEP_NAV } from '../../config/project-steps.data';

@Component({
  selector: 'app-project-step-nav',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './project-step-nav.component.html',
  styleUrl: './project-step-nav.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectStepNavComponent {
  private readonly toast = inject(ToastService);

  readonly projectId = input.required<string>();
  readonly activeStep = input.required<ProjectStep>();

  protected readonly steps = PROJECT_STEP_NAV;

  protected stepRoute(step: ProjectStep): string | null {
    const projectId = this.projectId();
    if (step === 'info') {
      return `/workspace/projects/${projectId}/info`;
    }
    if (step === 'needs') {
      return `/workspace/projects/${projectId}/needs`;
    }
    if (step === 'paths') {
      return `/workspace/projects/${projectId}/paths`;
    }
    if (step === 'modeling') {
      return `/workspace/projects/${projectId}/modeling`;
    }
    if (step === 'security') {
      return `/workspace/projects/${projectId}/security`;
    }
    if (step === 'endpoints') {
      return `/workspace/projects/${projectId}/endpoints`;
    }
    return null;
  }

  protected showComingSoon(label: string): void {
    this.toast.show(`"${label}" step is coming soon.`, { variant: 'info' });
  }
}
