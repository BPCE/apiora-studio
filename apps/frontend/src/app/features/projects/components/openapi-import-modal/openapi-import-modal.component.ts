import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
} from '@apiora/angular-ui';
import {
  isOpenApiStudioContentTooLarge,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
} from '@apiora/contracts';
import { isOpenApiImportFileName, normalizeOpenApiImportToYaml } from '@apiora/studio-spec';

export type OpenApiImportResult = {
  yaml: string;
  fileName: string;
};

@Component({
  selector: 'app-openapi-import-modal',
  standalone: true,
  imports: [
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    ButtonComponent,
  ],
  templateUrl: './openapi-import-modal.component.html',
  styleUrl: './openapi-import-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenApiImportModalComponent {
  readonly open = input(false);
  readonly heading = input('Import OpenAPI');
  readonly submitLabel = input('Open in OAS Edit');
  readonly submitting = input(false);

  readonly closed = output<void>();
  readonly imported = output<OpenApiImportResult>();

  private readonly fileInputRef = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  protected readonly fileName = signal('');
  protected readonly error = signal('');
  protected readonly dragOver = signal(false);
  protected readonly ready = signal(false);

  private importYaml = '';
  private reader?: FileReader;

  constructor() {
    effect(() => {
      if (!this.open()) {
        this.resetState();
      }
    });
  }

  protected close(): void {
    if (this.submitting()) {
      return;
    }
    this.closed.emit();
  }

  protected browse(): void {
    if (this.submitting()) {
      return;
    }
    this.fileInputRef()?.nativeElement.click();
  }

  protected onFileInputChange(event: Event): void {
    if (this.submitting()) {
      return;
    }
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      this.readFile(file);
    }
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.submitting()) {
      return;
    }
    this.dragOver.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragOver.set(false);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragOver.set(false);
    if (this.submitting()) {
      return;
    }
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.readFile(file);
    }
  }

  protected onDropzoneKeydown(event: KeyboardEvent): void {
    if (this.submitting()) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.browse();
    }
  }

  protected submit(): void {
    if (this.submitting() || !this.ready() || !this.importYaml.trim()) {
      this.error.set('Select a valid OpenAPI file first.');
      return;
    }
    this.imported.emit({
      yaml: this.importYaml,
      fileName: this.fileName(),
    });
  }

  private readFile(file: File): void {
    this.resetState();
    if (!isOpenApiImportFileName(file.name)) {
      this.importYaml = '';
      this.ready.set(false);
      this.fileName.set('');
      this.error.set('Supported formats: .yaml, .yml, .json.');
      return;
    }

    const reader = new FileReader();
    this.reader = reader;
    reader.onload = () => {
      if (!(reader.result instanceof ArrayBuffer)) return;
      // Include a leading BOM in raw admission, just like the HTTP string.
      const content = new TextDecoder('utf-8', { ignoreBOM: true }).decode(reader.result);
      if (isOpenApiStudioContentTooLarge(content)) {
        this.fileName.set(file.name);
        this.error.set(OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE);
        return;
      }
      const normalized = normalizeOpenApiImportToYaml(content);
      if (!normalized.ok) {
        this.importYaml = '';
        this.ready.set(false);
        this.fileName.set(file.name);
        this.error.set(normalized.error);
        return;
      }
      if (normalized.yaml !== content && isOpenApiStudioContentTooLarge(normalized.yaml)) {
        this.importYaml = '';
        this.ready.set(false);
        this.fileName.set(file.name);
        this.error.set(OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE);
        return;
      }
      this.importYaml = normalized.yaml;
      this.fileName.set(file.name);
      this.error.set('');
      this.ready.set(true);
    };
    reader.onerror = () => {
      this.importYaml = '';
      this.ready.set(false);
      this.fileName.set('');
      this.error.set('Failed to read this file.');
    };
    reader.readAsArrayBuffer(file);
  }

  private resetState(): void {
    this.reader?.abort();
    this.reader = undefined;
    this.importYaml = '';
    this.fileName.set('');
    this.error.set('');
    this.dragOver.set(false);
    this.ready.set(false);
  }
}
