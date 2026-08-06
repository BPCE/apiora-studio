import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  ViewEncapsulation,
} from '@angular/core';

export type TabVariant = 'workspace' | 'underline' | 'panel';

@Component({
  selector: 'apiora-tab-list',
  standalone: true,
  templateUrl: './tab-list.component.html',
  styleUrl: './tab-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'apiora-tab-list-host',
    role: 'presentation',
  },
})
export class TabListComponent {
  readonly variant = input<TabVariant>('underline');
  readonly selected = model<string>('');

  protected readonly tabsClass = computed(() => {
    switch (this.variant()) {
      case 'workspace':
        return 'apiora-workspace-tabs';
      case 'panel':
        return 'apiora-panel-tabs';
      default:
        return 'apiora-underline-tabs';
    }
  });

  select(value: string): void {
    this.selected.set(value);
  }
}
