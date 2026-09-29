import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
} from '@apiora/angular-ui';

@Component({
  selector: 'app-admin-confirm-delete',
  standalone: true,
  imports: [
    ButtonComponent,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
  ],
  templateUrl: './admin-confirm-delete.component.html',
  styleUrl: './admin-confirm-delete.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminConfirmDeleteComponent {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly titleId = input('admin-confirm-delete-title');
  readonly lead = input.required<string>();
  readonly targetLabel = input.required<string>();
  readonly targetValue = input('');
  readonly confirming = input(false);
  readonly confirmButtonLabel = input('Delete');

  readonly closed = output<void>();
  readonly confirmed = output<void>();

  protected onClosed(): void {
    if (!this.confirming()) {
      this.closed.emit();
    }
  }
}
