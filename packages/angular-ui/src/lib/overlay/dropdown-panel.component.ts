import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

@Component({
  selector: 'apiora-dropdown-panel',
  standalone: true,
  templateUrl: './dropdown-panel.component.html',
  styleUrl: './dropdown-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-dropdown-panel',
  },
})
export class DropdownPanelComponent {
  readonly open = model(false);
  readonly align = input<'start' | 'end'>('end');
  readonly width = input('18rem');
}
