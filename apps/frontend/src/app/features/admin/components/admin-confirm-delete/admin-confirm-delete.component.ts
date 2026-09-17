import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  ButtonComponent,
  FieldComponent,
  InputComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
} from '@apiora/angular-ui';

@Component({
  selector: 'app-admin-confirm-delete',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FieldComponent,
    InputComponent,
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
  readonly confirmLabel = input.required<string>();
  readonly confirmPlaceholder = input('');
  readonly confirmControlId = input('admin-confirm-delete-input');
  readonly confirmControl = input.required<FormControl<string>>();
  readonly hint = input('');
  readonly ready = input(false);
  readonly confirming = input(false);
  readonly confirmButtonLabel = input('Delete');

  readonly closed = output<void>();
  readonly confirmed = output<void>();
  readonly confirmInput = output<void>();

  protected onClosed(): void {
    if (!this.confirming()) {
      this.closed.emit();
    }
  }
}
