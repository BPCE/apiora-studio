import { inject, Injectable, signal, type WritableSignal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { ProjectLintDiagnosticResponse, ProjectStep } from '@apiora/contracts';

import { projectStepRouteSegment } from '../utils/project-format';
import {
  lintSeverityToFilter,
  type LinterSeverityFilter,
} from '../utils/lint/core/project-lint-display.util';
import { LINT_FIELD_HIGHLIGHT_MS } from '../utils/lint/core/project-lint-field-focus.util';
import { resolveLintNavigationTarget } from '../utils/lint/navigation/project-lint-navigation.util';

export const PROJECT_LINT_FIELD_QUERY = 'lintField';
export const PROJECT_LINT_SEVERITY_QUERY = 'lintSeverity';

export interface ProjectLintPendingFocus {
  step: ProjectStep;
  fieldId: string;
  severity: LinterSeverityFilter;
  diagnostic?: ProjectLintDiagnosticResponse;
}

export type ProjectLintFieldFocusHandler = (
  fieldId: string,
  severity: LinterSeverityFilter,
) => void;

export type SwaggerAsideTab = 'swagger' | 'guidelines' | 'linter';

@Injectable({ providedIn: 'root' })
export class ProjectLintNavigationService {
  private readonly router = inject(Router);
  private readonly pendingFocus = signal<ProjectLintPendingFocus | null>(null);
  private readonly pendingLinterAsideStep = signal<ProjectStep | null>(null);
  private readonly pendingLinterAsideDiagnostic = signal<ProjectLintDiagnosticResponse | null>(
    null,
  );
  private readonly asideDiagnosticHighlight = signal<ProjectLintDiagnosticResponse | null>(null);
  private asideHighlightClearTimer: ReturnType<typeof setTimeout> | null = null;

  readonly highlightedDiagnostic = this.asideDiagnosticHighlight.asReadonly();

  openProjectLinter(projectId: string, step: ProjectStep): void {
    this.pendingLinterAsideStep.set(step);
    void this.router.navigate(['/workspace/projects', projectId, projectStepRouteSegment(step)]);
  }

  activate(
    projectId: string,
    currentStep: ProjectStep,
    diagnostic: ProjectLintDiagnosticResponse,
    sameStepFocus?: ProjectLintFieldFocusHandler,
  ): void {
    const target = resolveLintNavigationTarget(diagnostic);
    if (!target) {
      return;
    }

    const severity = lintSeverityToFilter(diagnostic.severity);
    this.setAsideDiagnosticHighlight(diagnostic);
    this.pendingLinterAsideStep.set(target.step);
    this.pendingLinterAsideDiagnostic.set(diagnostic);

    if (target.step === currentStep) {
      this.pendingLinterAsideStep.set(null);
      this.pendingLinterAsideDiagnostic.set(null);
      sameStepFocus?.(target.fieldId ?? '', severity);
      return;
    }

    this.pendingFocus.set({
      step: target.step,
      fieldId: target.fieldId ?? '',
      severity,
      diagnostic,
    });

    void this.router.navigate(
      ['/workspace/projects', projectId, projectStepRouteSegment(target.step)],
      {
        queryParams: this.buildLintFocusQueryParams(target.fieldId, severity),
      },
    );
  }

  applyLinterAsideOnLanding(
    route: ActivatedRoute,
    step: ProjectStep,
    swaggerAsideTab: WritableSignal<SwaggerAsideTab>,
  ): ProjectLintPendingFocus | null {
    const pending = this.readLintFocusFromRoute(route, step);
    const shouldShowLinterAside = pending !== null || this.pendingLinterAsideStep() === step;

    if (shouldShowLinterAside) {
      swaggerAsideTab.set('linter');
    }

    let landingDiagnostic = pending?.diagnostic;
    if (this.pendingLinterAsideStep() === step) {
      const asideDiagnostic = this.pendingLinterAsideDiagnostic();
      if (asideDiagnostic) {
        this.setAsideDiagnosticHighlight(asideDiagnostic);
        landingDiagnostic = landingDiagnostic ?? asideDiagnostic;
      }
      this.pendingLinterAsideStep.set(null);
      this.pendingLinterAsideDiagnostic.set(null);
    }

    if (pending?.diagnostic) {
      this.setAsideDiagnosticHighlight(pending.diagnostic);
    }

    if (!pending) {
      return null;
    }

    return {
      ...pending,
      diagnostic: landingDiagnostic,
    };
  }

  consumePendingFocus(step: ProjectStep): ProjectLintPendingFocus | null {
    const pending = this.pendingFocus();
    if (!pending || pending.step !== step) {
      return null;
    }

    this.pendingFocus.set(null);
    return pending;
  }

  readLintFocusFromRoute(route: ActivatedRoute, step: ProjectStep): ProjectLintPendingFocus | null {
    const fromService = this.consumePendingFocus(step);
    if (fromService) {
      return fromService;
    }

    const fieldId = route.snapshot.queryParamMap.get(PROJECT_LINT_FIELD_QUERY);
    const severity = route.snapshot.queryParamMap.get(
      PROJECT_LINT_SEVERITY_QUERY,
    ) as LinterSeverityFilter | null;

    if (!fieldId || !severity) {
      return null;
    }

    return {
      step,
      fieldId,
      severity,
    };
  }

  clearLintFocusQueryParams(route: ActivatedRoute): void {
    if (
      !route.snapshot.queryParamMap.has(PROJECT_LINT_FIELD_QUERY) &&
      !route.snapshot.queryParamMap.has(PROJECT_LINT_SEVERITY_QUERY)
    ) {
      return;
    }

    void this.router.navigate([], {
      relativeTo: route,
      queryParams: {
        [PROJECT_LINT_FIELD_QUERY]: null,
        [PROJECT_LINT_SEVERITY_QUERY]: null,
      },
      replaceUrl: true,
    });
  }

  setAsideDiagnosticHighlight(diagnostic: ProjectLintDiagnosticResponse | null): void {
    if (this.asideHighlightClearTimer) {
      clearTimeout(this.asideHighlightClearTimer);
      this.asideHighlightClearTimer = null;
    }

    this.asideDiagnosticHighlight.set(diagnostic);

    if (!diagnostic) {
      return;
    }

    this.asideHighlightClearTimer = setTimeout(() => {
      this.asideDiagnosticHighlight.set(null);
      this.asideHighlightClearTimer = null;
    }, LINT_FIELD_HIGHLIGHT_MS);
  }

  private buildLintFocusQueryParams(
    fieldId: string | null,
    severity: LinterSeverityFilter,
  ): Record<string, string> {
    if (!fieldId) {
      return {};
    }

    return {
      [PROJECT_LINT_FIELD_QUERY]: fieldId,
      [PROJECT_LINT_SEVERITY_QUERY]: severity,
    };
  }
}
