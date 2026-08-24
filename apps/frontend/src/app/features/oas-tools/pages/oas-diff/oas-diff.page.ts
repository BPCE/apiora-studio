import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ButtonComponent } from '@apiora/angular-ui';
import { diffOpenApi, type DiffOpenApiResult } from '@apiora/oas-diff';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../../../projects/components/openapi-import-modal/openapi-import-modal.component';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { OasDiffResultComponent } from '../../components/oas-diff-result/oas-diff-result.component';
import { OasToolLayoutComponent } from '../../components/oas-tool-layout/oas-tool-layout.component';
import { OasYamlEditorComponent } from '../../components/oas-yaml-editor/oas-yaml-editor.component';

type DiffImportTarget = 'older' | 'newer';

@Component({
  selector: 'app-oas-diff-page',
  standalone: true,
  imports: [
    WorkspaceShellComponent,
    ButtonComponent,
    OpenApiImportModalComponent,
    OasToolLayoutComponent,
    OasYamlEditorComponent,
    OasDiffResultComponent,
  ],
  templateUrl: './oas-diff.page.html',
  styleUrl: './oas-diff.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OasDiffPage {
  private readonly auth = inject(AuthService);

  protected readonly olderYaml = signal('');
  protected readonly newerYaml = signal('');
  protected readonly result = signal<DiffOpenApiResult | null>(null);
  protected readonly importOpen = signal(false);
  protected readonly importTarget = signal<DiffImportTarget>('older');

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    return token ? readWorkspaceLabel(token) : 'Workspace';
  });

  protected compare(): void {
    this.result.set(diffOpenApi(this.olderYaml(), this.newerYaml()));
  }

  protected clear(): void {
    this.olderYaml.set('');
    this.newerYaml.set('');
    this.result.set(null);
  }

  protected openImport(target: DiffImportTarget): void {
    this.importTarget.set(target);
    this.importOpen.set(true);
  }

  protected closeImport(): void {
    this.importOpen.set(false);
  }

  protected onImported(imported: OpenApiImportResult): void {
    if (this.importTarget() === 'newer') {
      this.newerYaml.set(imported.yaml);
    } else {
      this.olderYaml.set(imported.yaml);
    }
    this.importOpen.set(false);
  }
}
