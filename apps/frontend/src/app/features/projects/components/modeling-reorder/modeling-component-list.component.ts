import { CdkDrag } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import {
  isModelingListReorderLocked,
  sortModelingListItems,
  type ModelingListSortMode,
} from '../modeling-list-sort/modeling-list-sort';
import {
  ModelingReorderDirective,
  ModelingReorderHandleDirective,
  type ModelingReorder,
} from './modeling-reorder.directive';

/** Existing reusable OpenAPI components, in document order unless sorted for display. */
@Component({
  selector: 'app-modeling-component-list',
  standalone: true,
  imports: [CdkDrag, ModelingReorderDirective, ModelingReorderHandleDirective],
  templateUrl: './modeling-component-list.component.html',
  styleUrl: './modeling-component-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingComponentListComponent {
  readonly names = input<string[]>([]);
  readonly sortMode = input<ModelingListSortMode>('document');
  readonly reordered = output<ModelingReorder>();

  protected readonly visibleNames = computed(() =>
    sortModelingListItems(this.names(), (name) => name, this.sortMode()),
  );

  protected readonly reorderLocked = computed(() => isModelingListReorderLocked(this.sortMode()));
}
