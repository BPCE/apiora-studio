import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';

@Component({
  selector: 'apiora-modal-header',
  standalone: true,
  imports: [ButtonComponent],
  templateUrl: './modal-header.component.html',
  styleUrl: './modal-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-modal-header',
  },
})
export class ModalHeaderComponent {
  readonly titleId = input('');
  readonly showClose = input(true);

  readonly close = output<void>();
}
