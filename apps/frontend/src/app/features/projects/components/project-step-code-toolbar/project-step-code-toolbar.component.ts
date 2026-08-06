import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../openapi-import-modal/openapi-import-modal.component';

@Component({
  selector: 'app-project-step-code-toolbar',
  standalone: true,
  imports: [OpenApiImportModalComponent],
  templateUrl: './project-step-code-toolbar.component.html',
  styleUrl: './project-step-code-toolbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectStepCodeToolbarComponent {
  readonly fullscreen = input(false);

  readonly fontSizeDecrease = output<void>();
  readonly fontSizeIncrease = output<void>();
  readonly fullscreenToggle = output<void>();
  readonly yamlImported = output<string>();

  protected readonly importModalOpen = signal(false);

  protected openImportModal(): void {
    this.importModalOpen.set(true);
  }

  protected closeImportModal(): void {
    this.importModalOpen.set(false);
  }

  protected onImported(result: OpenApiImportResult): void {
    this.importModalOpen.set(false);
    this.yamlImported.emit(result.yaml);
  }
}
