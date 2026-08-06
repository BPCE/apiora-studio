import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'apiora-segment-group',
  standalone: true,
  templateUrl: './segment-group.component.html',
  styleUrl: './segment-group.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-segment-group',
    role: 'group',
    '[attr.aria-label]': 'ariaLabel() || null',
  },
})
export class SegmentGroupComponent {
  readonly ariaLabel = input('');
}
