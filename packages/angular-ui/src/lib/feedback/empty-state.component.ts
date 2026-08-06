import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'apiora-empty-state',
  standalone: true,
  templateUrl: './empty-state.component.html',
  styleUrl: './empty-state.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-empty-state',
  },
})
export class EmptyStateComponent {
  readonly title = input('');
  readonly description = input('');
}
