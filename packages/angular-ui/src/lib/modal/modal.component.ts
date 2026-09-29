import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  input,
  output,
} from '@angular/core';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

@Component({
  selector: 'apiora-modal',
  standalone: true,
  templateUrl: './modal.component.html',
  styleUrl: './modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-modal',
    '[class.apiora-modal--open]': 'open()',
    '[attr.aria-hidden]': '!open()',
  },
})
export class ModalComponent {
  readonly open = input(false);
  readonly size = input<ModalSize>('md');
  readonly labelledBy = input('');
  readonly closeOnBackdrop = input(true);
  readonly closeOnEscape = input(true);
  readonly bodyScroll = input(false);

  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open() && this.closeOnEscape()) {
      this.closed.emit();
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (!this.closeOnBackdrop()) {
      return;
    }
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }
}
