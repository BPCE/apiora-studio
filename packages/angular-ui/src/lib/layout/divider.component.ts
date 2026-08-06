import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'apiora-divider',
  standalone: true,
  template: '',
  styleUrl: './divider.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-divider',
    role: 'separator',
    '[class.apiora-divider--vertical]': 'vertical()',
    '[attr.aria-orientation]': 'vertical() ? "vertical" : "horizontal"',
  },
})
export class DividerComponent {
  readonly vertical = input(false);
}
