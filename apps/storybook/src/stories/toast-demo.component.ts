import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ButtonComponent, ToastHostComponent, ToastService } from '@apiora/angular-ui';

@Component({
  selector: 'story-toast-demo',
  standalone: true,
  imports: [ButtonComponent, ToastHostComponent],
  template: `
    <apiora-button variant="primary" (clicked)="show()">Show toast</apiora-button>
    <apiora-toast-host />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastDemoComponent {
  private readonly toast = inject(ToastService);

  show(): void {
    this.toast.show('Spec saved successfully', { variant: 'success' });
  }
}
