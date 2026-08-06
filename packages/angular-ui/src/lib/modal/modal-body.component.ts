import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'apiora-modal-body',
  standalone: true,
  templateUrl: './modal-body.component.html',
  styleUrl: './modal-body.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-modal-body',
  },
})
export class ModalBodyComponent {}
