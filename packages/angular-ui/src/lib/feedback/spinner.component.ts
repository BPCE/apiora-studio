import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ControlSize } from '../types/control-size';

@Component({
  selector: 'apiora-spinner',
  standalone: true,
  templateUrl: './spinner.component.html',
  styleUrl: './spinner.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-spinner',
    role: 'status',
    '[class.apiora-spinner--sm]': 'size() === "sm"',
    '[class.apiora-spinner--md]': 'size() === "md"',
    '[attr.aria-label]': 'label()',
  },
})
export class SpinnerComponent {
  readonly size = input<ControlSize>('md');
  readonly label = input('Loading');
}
