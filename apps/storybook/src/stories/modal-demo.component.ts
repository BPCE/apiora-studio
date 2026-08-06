import { Component, signal } from '@angular/core';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
} from '@apiora/angular-ui';

@Component({
  selector: 'story-modal-demo',
  standalone: true,
  imports: [
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    ButtonComponent,
  ],
  template: `
    <apiora-button variant="primary" (clicked)="reopen()">Open modal</apiora-button>
    <apiora-modal [open]="open()" (closed)="close()" labelledBy="import-title" size="lg">
      <apiora-modal-header titleId="import-title" (close)="close()">Load OpenAPI file</apiora-modal-header>
      <apiora-modal-body>
        Drop a <code>.yaml</code> or <code>.json</code> file to load it in the editor.
      </apiora-modal-body>
      <apiora-modal-footer>
        <apiora-button variant="secondary" (clicked)="close()">Cancel</apiora-button>
        <apiora-button variant="primary">Load in editor</apiora-button>
      </apiora-modal-footer>
    </apiora-modal>
  `,
})
export class ModalDemoComponent {
  readonly open = signal(false);

  close(): void {
    this.open.set(false);
  }

  reopen(): void {
    this.open.set(true);
  }
}
