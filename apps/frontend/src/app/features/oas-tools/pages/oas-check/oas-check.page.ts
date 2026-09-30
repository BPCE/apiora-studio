import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent, FieldComponent, SelectComponent } from '@apiora/angular-ui';
import type { CheckProblem } from '@apiora/oas-diagnostics';
import type { Ruleset } from '@apiora/contracts';
import { catchError, of } from 'rxjs';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { OasCheckApiService } from '../../../../core/oas-check/oas-check-api.service';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../../../projects/components/openapi-import-modal/openapi-import-modal.component';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { OasCheckResultsComponent } from '../../components/oas-check-results/oas-check-results.component';
import { OasToolLayoutComponent } from '../../components/oas-tool-layout/oas-tool-layout.component';
import { OasYamlEditorComponent } from '../../components/oas-yaml-editor/oas-yaml-editor.component';
import {
  CHECK_PROBLEM_SEVERITY_FILTERS,
  checkSeverityFilterLabel,
  checkSeverityFilterTitle,
  enrichCheckProblemsWithYamlLines,
  type CheckProblemGroup,
} from '../../utils/oas-check-results.util';

/** Sentinel value for the platform default ruleset (maps to `rulesetId: null`). */
const PLATFORM_DEFAULT_OPTION_ID = '';

export type OasCheckPageResult = {
  ok: boolean;
  problems: CheckProblem[];
  summary: { error: number; warn: number; info: number };
  rulesetId: string | null;
};

@Component({
  selector: 'app-oas-check-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    WorkspaceShellComponent,
    ButtonComponent,
    FieldComponent,
    SelectComponent,
    OpenApiImportModalComponent,
    OasToolLayoutComponent,
    OasYamlEditorComponent,
    OasCheckResultsComponent,
  ],
  templateUrl: './oas-check.page.html',
  styleUrl: './oas-check.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OasCheckPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly oasCheckApi = inject(OasCheckApiService);
  private readonly rulesetsApi = inject(RulesetsApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly editor = viewChild(OasYamlEditorComponent);

  protected readonly yaml = signal('');
  protected readonly result = signal<OasCheckPageResult | null>(null);
  protected readonly importOpen = signal(false);
  protected readonly checking = signal(false);
  protected readonly checkError = signal<string | null>(null);
  protected readonly rulesets = signal<Ruleset[]>([]);
  protected readonly rulesetsLoadFailed = signal(false);
  protected readonly activeSeverityFilter = signal<CheckProblemGroup | null>(null);
  protected readonly severityFilters = CHECK_PROBLEM_SEVERITY_FILTERS;
  protected readonly severityFilterLabel = checkSeverityFilterLabel;
  protected readonly severityFilterTitle = checkSeverityFilterTitle;

  protected readonly rulesetControl = new FormControl(PLATFORM_DEFAULT_OPTION_ID, {
    nonNullable: true,
  });

  protected readonly rulesetOptions = computed(() => {
    const items = this.rulesets();
    const platform = items.find((item) => item.isPlatformDefault);
    const catalogue = items
      .filter((item) => !item.isPlatformDefault)
      .slice()
      .sort((left, right) =>
        left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }),
      );

    const options: Array<{ id: string; label: string }> = [
      {
        id: PLATFORM_DEFAULT_OPTION_ID,
        label: platform?.name ?? 'Apiora platform default',
      },
    ];
    for (const ruleset of catalogue) {
      options.push({ id: ruleset.id, label: ruleset.name });
    }
    return options;
  });

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    return token ? readWorkspaceLabel(token) : 'Workspace';
  });

  protected readonly summary = computed(() => this.result()?.summary ?? null);

  protected readonly locatedProblems = computed(() => {
    const result = this.result();
    if (!result) {
      return null;
    }
    return enrichCheckProblemsWithYamlLines(result.problems, this.yaml());
  });

  constructor() {
    this.rulesetControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.yaml().trim()) {
        this.check();
      }
    });
  }

  ngOnInit(): void {
    this.rulesetsApi
      .listWorkspace()
      .pipe(
        catchError(() => {
          this.rulesetsLoadFailed.set(true);
          return of({ items: [] as Ruleset[] });
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        this.rulesets.set(response.items);
      });
  }

  protected check(): void {
    const content = this.yaml();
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
        rulesetId: null,
      });
      this.checkError.set(null);
      return;
    }

    const selected = this.rulesetControl.getRawValue();
    const rulesetId = selected.trim() ? selected : null;

    this.checking.set(true);
    this.checkError.set(null);
    this.activeSeverityFilter.set(null);

    this.oasCheckApi
      .check({ content, rulesetId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.checking.set(false);
          this.result.set({
            ok: response.ok,
            problems: response.problems,
            summary: response.summary,
            rulesetId: response.rulesetId,
          });
        },
        error: () => {
          this.checking.set(false);
          this.result.set(null);
          this.checkError.set('Could not run Spectral check. Try again.');
        },
      });
  }

  protected clear(): void {
    this.yaml.set('');
    this.result.set(null);
    this.checkError.set(null);
    this.activeSeverityFilter.set(null);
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
    this.check();
  }

  protected onProblemActivate(problem: CheckProblem): void {
    this.editor()?.focusLocation(problem.line, problem.column);
  }
}
