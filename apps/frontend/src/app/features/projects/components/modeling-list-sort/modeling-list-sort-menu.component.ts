import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import {
  MODELING_LIST_SORT_LABELS,
  nextModelingListSortMode,
  type ModelingListSortMode,
} from './modeling-list-sort';

@Component({
  selector: 'app-modeling-list-sort-menu',
  standalone: true,
  templateUrl: './modeling-list-sort-menu.component.html',
  styleUrl: './modeling-list-sort-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingListSortMenuComponent {
  readonly mode = input.required<ModelingListSortMode>();
  readonly modeChange = output<ModelingListSortMode>();

  protected readonly labels = MODELING_LIST_SORT_LABELS;

  protected triggerLabel(): string {
    return `Sort: ${this.labels[this.mode()]}`;
  }

  protected triggerIcon(): string {
    switch (this.mode()) {
      case 'asc':
        return 'ph-sort-ascending';
      case 'desc':
        return 'ph-sort-descending';
      default:
        return 'ph-arrows-down-up';
    }
  }

  protected cycleMode(event: Event): void {
    event.stopPropagation();
    this.modeChange.emit(nextModelingListSortMode(this.mode()));
  }
}
