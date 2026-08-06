import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { BadgeVariant } from '../badge/badge.component';

@Component({
  selector: 'apiora-toast',
  standalone: true,
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-toast',
    role: 'status',
    'aria-live': 'polite',
    '[class.apiora-toast--neutral]': 'variant() === "neutral"',
    '[class.apiora-toast--primary]': 'variant() === "primary"',
    '[class.apiora-toast--success]': 'variant() === "success"',
    '[class.apiora-toast--warning]': 'variant() === "warning"',
    '[class.apiora-toast--danger]': 'variant() === "danger"',
    '[class.apiora-toast--info]': 'variant() === "info"',
  },
})
export class ToastComponent {
  readonly message = input.required<string>();
  readonly variant = input<BadgeVariant>('neutral');

  readonly dismissed = output<void>();
}
