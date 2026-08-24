import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent, FieldComponent, SelectComponent } from '@apiora/angular-ui';
import {
  checkOpenApiWithRuleset,
  OAS_CHECK_RULESET_OPTIONS,
  type OasCheckResult,
} from '@apiora/oas-check';
import type { CheckProblem } from '@apiora/oas-diagnostics';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../../../projects/components/openapi-import-modal/openapi-import-modal.component';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { OasCheckResultsComponent } from '../../components/oas-check-results/oas-check-results.component';
import { OasToolLayoutComponent } from '../../components/oas-tool-layout/oas-tool-layout.component';
import { OasYamlEditorComponent } from '../../components/oas-yaml-editor/oas-yaml-editor.component';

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
export class OasCheckPage {
  private readonly auth = inject(AuthService);
  private readonly editor = viewChild(OasYamlEditorComponent);

  protected readonly yaml = signal('');
  protected readonly result = signal<OasCheckResult | null>(null);
  protected readonly importOpen = signal(false);
  protected readonly rulesetOptions = OAS_CHECK_RULESET_OPTIONS;
  protected readonly rulesetControl = new FormControl(OAS_CHECK_RULESET_OPTIONS[0]!.id, {
    nonNullable: true,
  });

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    return token ? readWorkspaceLabel(token) : 'Workspace';
  });

  protected readonly summary = computed(() => this.result()?.summary ?? null);

  constructor() {
    this.rulesetControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.yaml().trim()) {
        this.check();
      }
    });
  }

  protected check(): void {
    this.result.set(checkOpenApiWithRuleset(this.yaml(), this.rulesetControl.getRawValue()));
  }

  protected clear(): void {
    this.yaml.set('');
    this.result.set(null);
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
