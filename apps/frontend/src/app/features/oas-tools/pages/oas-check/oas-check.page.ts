import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@apiora/angular-ui';
import { isOasCheckContentTooLarge, OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE } from '@apiora/contracts';
import type { CheckProblem } from '@apiora/oas-diagnostics';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { OasCheckApiService } from '../../../../core/oas-check/oas-check-api.service';
import { ConfirmDialogComponent } from '../../../../shared/confirm-dialog/confirm-dialog.component';
import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../../../projects/components/openapi-import-modal/openapi-import-modal.component';
import { ProjectRulesetPickerComponent } from '../../../projects/components/project-ruleset-picker/project-ruleset-picker.component';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { OasCheckResultsComponent } from '../../components/oas-check-results/oas-check-results.component';
import { OasToolLayoutComponent } from '../../components/oas-tool-layout/oas-tool-layout.component';
import { downloadTextFile } from '../../utils/download-text-file.util';
import { bindProjectSpecUnloadGuard } from '../../../projects/utils/project-spec-save.queue';
import { OasYamlEditorComponent } from '../../components/oas-yaml-editor/oas-yaml-editor.component';
import { LARGE_OPENAPI_IMPORT_CHARS } from '../../../projects/utils/openapi-import-size.util';
import {
  CHECK_PROBLEM_SEVERITY_FILTERS,
  checkSeverityFilterLabel,
  checkSeverityFilterTitle,
  enrichCheckProblemsWithYamlLines,
  type CheckProblemGroup,
} from '../../utils/oas-check-results.util';

export type OasCheckPageResult = {
  ok: boolean;
  problems: CheckProblem[];
  summary: { error: number; warn: number; info: number };
  problemsTruncated: boolean;
  rulesetId: string | null;
};

@Component({
  selector: 'app-oas-check-page',
  standalone: true,
  imports: [
    WorkspaceShellComponent,
    ButtonComponent,
    ConfirmDialogComponent,
    ProjectRulesetPickerComponent,
    OpenApiImportModalComponent,
    OasToolLayoutComponent,
    OasYamlEditorComponent,
    OasCheckResultsComponent,
  ],
  templateUrl: './oas-check.page.html',
  styleUrl: './oas-check.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OasCheckPage {
  private readonly auth = inject(AuthService);
  private readonly oasCheckApi = inject(OasCheckApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly editor = viewChild(OasYamlEditorComponent);

  protected readonly yaml = signal('');

  protected readonly sizeError = computed(() =>
    isOasCheckContentTooLarge(this.yaml()) ? OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE : null,
  );
  protected readonly result = signal<OasCheckPageResult | null>(null);
  protected readonly importOpen = signal(false);
  protected readonly checking = signal(false);
  protected readonly checkError = signal<string | null>(null);
  protected readonly rulesetsLoadFailed = signal(false);
  protected readonly selectedRulesetId = signal<string | null>(null);
  protected readonly activeSeverityFilter = signal<CheckProblemGroup | null>(null);
  protected readonly severityFilters = CHECK_PROBLEM_SEVERITY_FILTERS;
  protected readonly severityFilterLabel = checkSeverityFilterLabel;
  protected readonly severityFilterTitle = checkSeverityFilterTitle;

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    return token ? readWorkspaceLabel(token) : 'Workspace';
  });

  protected readonly summary = computed(() => this.result()?.summary ?? null);

  protected readonly largeCheckPending = computed(
    () => this.checking() && this.yaml().length >= LARGE_OPENAPI_IMPORT_CHARS,
  );

  protected readonly locatedProblems = computed(() => {
    const result = this.result();
    if (!result) {
      return null;
    }
    return enrichCheckProblemsWithYamlLines(result.problems, this.yaml());
  });

  constructor() {
    bindProjectSpecUnloadGuard(this.destroyRef, () => this.hasOversizedDraft());
  }

  hasOversizedDraft(): boolean {
    this.editor()?.flushPendingChange();
    return !!this.sizeError();
  }

  protected exportDraft(): void {
    this.editor()?.flushPendingChange();
    downloadTextFile(this.yaml(), 'draft.yaml', 'text/yaml;charset=utf-8');
  }

  protected onRulesetLoadFailed(failed: boolean): void {
    this.rulesetsLoadFailed.set(failed);
  }

  protected onRulesetChange(nextId: string | null): void {
    this.selectedRulesetId.set(nextId);
    if (this.yaml().trim()) {
      this.check();
    }
  }

  protected onYamlChange(text: string): void {
    this.yaml.set(text);
    this.result.set(null);
    this.checkError.set(null);
  }

  protected check(): void {
    this.editor()?.flushPendingChange();
    const content = this.yaml();
    if (this.sizeError()) {
      this.activeSeverityFilter.set(null);
      this.result.set(null);
      return;
    }
    if (!content.trim()) {
      this.activeSeverityFilter.set(null);
      this.result.set({
        ok: false,
        problems: [
          {
            severity: 'error',
            code: 'empty-spec',
            message: 'Paste an OpenAPI spec before validating.',
          },
        ],
        summary: { error: 1, warn: 0, info: 0 },
        problemsTruncated: false,
        rulesetId: null,
      });
      this.checkError.set(null);
      return;
    }

    const rulesetId = this.selectedRulesetId();

    this.checking.set(true);
    this.checkError.set(null);
    this.activeSeverityFilter.set(null);
    this.result.set(null);

    this.oasCheckApi
      .check({ content, rulesetId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.checking.set(false);
          if (this.yaml() !== content) return;
          this.result.set({
            ok: response.ok,
            problems: response.problems,
            summary: response.summary,
            problemsTruncated: response.problemsTruncated === true,
            rulesetId: response.rulesetId,
          });
        },
        error: (error: unknown) => {
          this.checking.set(false);
          if (this.yaml() !== content) return;
          this.result.set(null);
          this.checkError.set(resolveOasCheckErrorMessage(error));
        },
      });
  }

  protected clear(): void {
    this.yaml.set('');
    this.result.set(null);
    this.checkError.set(null);
    this.activeSeverityFilter.set(null);
  }

  protected closeCheckError(): void {
    this.checkError.set(null);
  }

  protected toggleSeverityFilter(severity: CheckProblemGroup): void {
    this.activeSeverityFilter.update((current) => (current === severity ? null : severity));
  }

  protected openImport(): void {
    this.importOpen.set(true);
  }

  protected closeImport(): void {
    this.importOpen.set(false);
  }

  protected onImported(imported: OpenApiImportResult): void {
    this.yaml.set(imported.yaml);
    this.importOpen.set(false);
    if (isOasCheckContentTooLarge(imported.yaml)) {
      this.checking.set(false);
      this.result.set(null);
      this.activeSeverityFilter.set(null);
      this.checkError.set(OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE);
      return;
    }
    // Let Ace paint larger documents before posting the Spectral payload.
    setTimeout(() => this.check(), 0);
  }

  protected onProblemActivate(problem: CheckProblem): void {
    let target = problem;
    if ((problem.line == null || problem.line <= 1) && problem.path) {
      const [enriched] = enrichCheckProblemsWithYamlLines([problem], this.yaml());
      if (enriched) {
        target = enriched;
      }
    }
    this.editor()?.focusLocation(target.line, target.column);
  }
}

const resolveOasCheckErrorMessage = (error: unknown): string => {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as { message?: unknown } | null;
    if (typeof body?.message === 'string' && body.message.trim()) {
      return body.message.trim();
    }
    if (Array.isArray(body?.message) && body.message.length > 0) {
      const first = body.message.find((item): item is string => typeof item === 'string');
      if (first?.trim()) {
        return first.trim();
      }
    }
  }
  return 'Could not run Spectral check. Try again.';
};
