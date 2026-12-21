import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  isOpenApiStudioContentTooLarge,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
} from '@apiora/contracts';
import { ButtonComponent, ToastService } from '@apiora/angular-ui';
import { checkOpenApi } from '@apiora/oas-parser';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { contractExportFilename } from '../../../../core/utils/contract-export-filename';
import { SwaggerPreviewComponent } from '../../../projects/components/swagger-preview/swagger-preview.component';
import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../../../projects/components/openapi-import-modal/openapi-import-modal.component';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { OasToolLayoutComponent } from '../../components/oas-tool-layout/oas-tool-layout.component';
import { bindProjectSpecUnloadGuard } from '../../../projects/utils/project-spec-save.queue';
import { OasYamlEditorComponent } from '../../components/oas-yaml-editor/oas-yaml-editor.component';
import { downloadTextFile } from '../../utils/download-text-file.util';
import { readOasEditDraft, writeOasEditDraft } from '../../utils/oas-edit-draft.storage';
import { buildOasEditPreview } from '../../utils/oas-edit-preview.util';

@Component({
  selector: 'app-oas-edit-page',
  standalone: true,
  imports: [
    WorkspaceShellComponent,
    ButtonComponent,
    OpenApiImportModalComponent,
    OasToolLayoutComponent,
    OasYamlEditorComponent,
    SwaggerPreviewComponent,
  ],
  templateUrl: './oas-edit.page.html',
  styleUrl: './oas-edit.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OasEditPage {
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  protected readonly yaml = signal(readOasEditDraft());
  protected readonly importOpen = signal(false);

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    return token ? readWorkspaceLabel(token) : 'Workspace';
  });

  private readonly editor = viewChild(OasYamlEditorComponent);
  protected readonly oversized = computed(() => isOpenApiStudioContentTooLarge(this.yaml()));
  protected readonly preview = computed(() =>
    this.oversized()
      ? { ...buildOasEditPreview(''), parseError: OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE }
      : buildOasEditPreview(this.yaml()),
  );

  constructor() {
    bindProjectSpecUnloadGuard(inject(DestroyRef), () => this.hasOversizedDraft());
  }

  hasOversizedDraft(): boolean {
    this.editor()?.flushPendingChange();
    return this.oversized();
  }

  protected onYamlChange(text: string): void {
    this.yaml.set(text);
    writeOasEditDraft(text);
  }

  protected openImport(): void {
    this.importOpen.set(true);
  }

  protected closeImport(): void {
    this.importOpen.set(false);
  }

  protected onImported(imported: OpenApiImportResult): void {
    this.onYamlChange(imported.yaml);
    this.importOpen.set(false);
  }

  protected exportYaml(): void {
    this.editor()?.flushPendingChange();
    const text = this.yaml();
    if (this.oversized()) {
      downloadTextFile(text, 'draft.yaml', 'text/yaml;charset=utf-8');
      return;
    }
    if (!text.trim()) {
      this.toast.show('Nothing to export.', { variant: 'info' });
      return;
    }

    const parsed = checkOpenApi(text, { level: 'syntax' });
    if (!parsed.ok) {
      this.toast.show(parsed.problems[0]?.message ?? 'Cannot export: invalid YAML.', {
        variant: 'danger',
      });
      return;
    }

    downloadTextFile(text, contractExportFilename(text, 'yaml'), 'text/yaml;charset=utf-8');
  }
}
