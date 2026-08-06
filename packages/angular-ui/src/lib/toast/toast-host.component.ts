import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastComponent } from './toast.component';
import { ToastService } from './toast.service';

@Component({
  selector: 'apiora-toast-host',
  standalone: true,
  imports: [ToastComponent],
  templateUrl: './toast-host.component.html',
  styleUrl: './toast-host.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-toast-host',
    'aria-live': 'polite',
    'aria-relevant': 'additions',
  },
})
export class ToastHostComponent {
  protected readonly toastService = inject(ToastService);

  dismiss(id: string): void {
    this.toastService.dismiss(id);
  }
}
