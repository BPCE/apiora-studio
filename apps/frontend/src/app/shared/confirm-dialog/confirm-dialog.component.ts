import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
} from '@apiora/angular-ui';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [
    ButtonComponent,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
  ],
  templateUrl: './confirm-dialog.component.html',
  styleUrl: './confirm-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly titleId = input('confirm-dialog-title');
  readonly lead = input.required<string>();
  readonly detail = input('');
  readonly tone = input<'default' | 'danger'>('default');
  readonly confirming = input(false);
  readonly confirmButtonLabel = input('Confirm');
  readonly confirmVariant = input<'danger' | 'primary'>('danger');

  readonly closed = output<void>();
  readonly confirmed = output<void>();

  protected onClosed(): void {
    if (!this.confirming()) {
      this.closed.emit();
    }
  }
}
