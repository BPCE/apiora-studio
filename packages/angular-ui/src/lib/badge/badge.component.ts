import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type BadgeVariant = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

@Component({
  selector: 'apiora-badge',
  standalone: true,
  templateUrl: './badge.component.html',
  styleUrl: './badge.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-badge',
    '[class.apiora-badge--neutral]': 'variant() === "neutral"',
    '[class.apiora-badge--primary]': 'variant() === "primary"',
    '[class.apiora-badge--success]': 'variant() === "success"',
    '[class.apiora-badge--warning]': 'variant() === "warning"',
    '[class.apiora-badge--danger]': 'variant() === "danger"',
    '[class.apiora-badge--info]': 'variant() === "info"',
  },
})
export class BadgeComponent {
  readonly variant = input<BadgeVariant>('neutral');
}
