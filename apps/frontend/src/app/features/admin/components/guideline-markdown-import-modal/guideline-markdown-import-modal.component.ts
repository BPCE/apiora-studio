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
  isMarkdownImportFileName,
  normalizeMarkdownImportContent,
} from './guideline-markdown-import.util';

export type GuidelineMarkdownImportResult = {
  content: string;
  fileName: string;
};

@Component({
  selector: 'app-guideline-markdown-import-modal',
  standalone: true,
  imports: [
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    ButtonComponent,
  ],
  templateUrl: './guideline-markdown-import-modal.component.html',
  styleUrl: './guideline-markdown-import-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuidelineMarkdownImportModalComponent {
  readonly open = input(false);
  readonly heading = input('Import Markdown');
  readonly submitLabel = input('Import guideline');
  readonly submitting = input(false);

  readonly closed = output<void>();
  readonly imported = output<GuidelineMarkdownImportResult>();

  private readonly fileInputRef = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  protected readonly fileName = signal('');
  protected readonly error = signal('');
  protected readonly dragOver = signal(false);
  protected readonly ready = signal(false);

  private importContent = '';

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
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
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
    if (this.submitting() || !this.ready() || !this.importContent.trim()) {
      this.error.set('Select a valid Markdown file first.');
      return;
    }
    this.imported.emit({
      content: this.importContent,
      fileName: this.fileName(),
    });
  }

  private readFile(file: File): void {
    if (!isMarkdownImportFileName(file.name)) {
      this.importContent = '';
      this.ready.set(false);
      this.fileName.set('');
      this.error.set('Supported formats: .md, .markdown.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const content = normalizeMarkdownImportContent(raw);
      if (!content.trim()) {
        this.importContent = '';
        this.ready.set(false);
        this.fileName.set(file.name);
        this.error.set('The file is empty.');
        return;
      }
      this.importContent = content;
      this.fileName.set(file.name);
      this.error.set('');
      this.ready.set(true);
    };
    reader.onerror = () => {
      this.importContent = '';
      this.ready.set(false);
      this.fileName.set('');
      this.error.set('Failed to read this file.');
    };
    reader.readAsText(file);
  }

  private resetState(): void {
    this.importContent = '';
    this.fileName.set('');
    this.error.set('');
    this.dragOver.set(false);
    this.ready.set(false);
  }
}
