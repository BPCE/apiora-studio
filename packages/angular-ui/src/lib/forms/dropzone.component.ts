import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

@Component({
  selector: 'apiora-dropzone',
  standalone: true,
  templateUrl: './dropzone.component.html',
  styleUrl: './dropzone.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-dropzone',
    '[class.apiora-dropzone--disabled]': 'disabled()',
  },
})
export class DropzoneComponent {
  readonly accept = input('.yaml,.yml,.json');
  readonly disabled = input(false);
  readonly ariaLabel = input('Drop file here or browse');

  readonly filesSelected = output<FileList>();

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  onKeydown(event: KeyboardEvent): void {
    if (this.disabled()) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openPicker();
    }
  }

  onClick(): void {
    if (!this.disabled()) {
      this.openPicker();
    }
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    if (this.disabled() || !event.dataTransfer?.files?.length) {
      return;
    }
    this.filesSelected.emit(event.dataTransfer.files);
  }

  onFileChange(event: Event): void {
    const files = (event.target as HTMLInputElement).files;
    if (files?.length) {
      this.filesSelected.emit(files);
    }
  }

  private openPicker(): void {
    this.fileInput()?.nativeElement.click();
  }
}
