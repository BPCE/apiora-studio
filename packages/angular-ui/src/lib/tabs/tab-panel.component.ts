import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { TabListComponent } from './tab-list.component';

@Component({
  selector: 'apiora-tab-panel',
  standalone: true,
  templateUrl: './tab-panel.component.html',
  styleUrl: './tab-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'apiora-tab-panel',
    role: 'tabpanel',
    '[attr.hidden]': 'isHidden() ? true : null',
    '[attr.aria-hidden]': 'isHidden()',
  },
})
export class TabPanelComponent {
  readonly value = input.required<string>();

  private readonly tabList = inject(TabListComponent, { host: true });

  protected readonly isHidden = computed(
    () => this.tabList.selected() !== this.value(),
  );
}
