import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'apiora-modal-footer',
  standalone: true,
  templateUrl: './modal-footer.component.html',
  styleUrl: './modal-footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-modal-footer',
  },
})
export class ModalFooterComponent {}
