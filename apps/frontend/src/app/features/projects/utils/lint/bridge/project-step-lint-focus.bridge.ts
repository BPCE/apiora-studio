import type { ActivatedRoute } from '@angular/router';
import type { WritableSignal } from '@angular/core';
import type { ProjectLintDiagnosticResponse, ProjectStep } from '@apiora/contracts';

import {
  ProjectLintNavigationService,
  type SwaggerAsideTab,
} from '../../../services/project-lint-navigation.service';
import { scheduleLintFieldFocus } from '../core/project-lint-field-focus.util';
import type { LinterSeverityFilter } from '../core/project-lint-display.util';

export type ProjectStepLintFocusCallback = (
  diagnostic: ProjectLintDiagnosticResponse | undefined,
  severity: LinterSeverityFilter,
  preferredFieldId: string,
  onSuccess?: () => void,
) => void;

export interface DiagnosticActivation {
  diagnostic: ProjectLintDiagnosticResponse;
  publishedSource: string | undefined;
}

export interface ProjectStepLintFocusBridgeOptions {
  yamlEditorRef?: () =>
    | {
        focusDiagnostic(
          diagnostic: ProjectLintDiagnosticResponse,
          publishedSource: string | undefined,
        ): void;
      }
    | undefined;
  getProjectId: () => string;
  step: ProjectStep;
  route: ActivatedRoute;
  lintNavigation: ProjectLintNavigationService;
  swaggerAsideTab: WritableSignal<SwaggerAsideTab>;
  focusLint: ProjectStepLintFocusCallback;
}

/**
 * Shared linter aside behaviour (activate diagnostic, landing focus) for journey steps.
 */
export class ProjectStepLintFocusBridge {
  constructor(private readonly options: ProjectStepLintFocusBridgeOptions) {}

  onDiagnosticActivate({ diagnostic, publishedSource }: DiagnosticActivation): void {
    this.options.swaggerAsideTab.set('linter');
    const editor = this.options.yamlEditorRef?.();
    if (editor) {
      this.options.lintNavigation.setAsideDiagnosticHighlight(diagnostic);
      editor.focusDiagnostic(diagnostic, publishedSource);
      return;
    }
    this.options.lintNavigation.activate(
      this.options.getProjectId(),
      this.options.step,
      diagnostic,
      (_fieldId, severity) => {
        this.focusLint(diagnostic, severity);
      },
    );
  }

  applyPendingFocusOnLanding(): void {
    const pending = this.options.lintNavigation.applyLinterAsideOnLanding(
      this.options.route,
      this.options.step,
      this.options.swaggerAsideTab,
    );
    if (!pending) {
      return;
    }

    scheduleLintFieldFocus(() => {
      this.focusLint(pending.diagnostic, pending.severity, pending.fieldId, () => {
        this.options.lintNavigation.clearLintFocusQueryParams(this.options.route);
      });
    });
  }

  private focusLint(
    diagnostic: ProjectLintDiagnosticResponse | undefined,
    severity: LinterSeverityFilter,
    preferredFieldId = '',
    onSuccess?: () => void,
  ): void {
    this.options.focusLint(diagnostic, severity, preferredFieldId, onSuccess);
  }
}
