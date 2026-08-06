import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from '@angular/core';
import { TabListComponent } from './tab-list.component';

@Component({
  selector: 'apiora-tab',
  standalone: true,
  templateUrl: './tab.component.html',
  styleUrl: './tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'apiora-tab-host',
    role: 'presentation',
  },
})
export class TabComponent {
  readonly value = input.required<string>();

  private readonly tabList = inject(TabListComponent, { host: true });

  protected readonly isActive = computed(
    () => this.tabList.selected() === this.value(),
  );

  protected readonly tabClass = computed(() => {
    const variant = this.tabList.variant();
    const base =
      variant === 'workspace'
        ? 'apiora-workspace-tab'
        : variant === 'panel'
          ? 'apiora-panel-tab'
          : 'apiora-underline-tab';
    return this.isActive() ? `${base} ${base}--active` : base;
  });

  select(): void {
    this.tabList.select(this.value());
  }
}
