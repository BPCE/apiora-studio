import { CdkDrag } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import type { ModelingParameter } from '@apiora/studio-spec';

import {
  isModelingListReorderLocked,
  sortModelingListItems,
  type ModelingListSortMode,
} from '../modeling-list-sort/modeling-list-sort';
import {
  ModelingReorderDirective,
  ModelingReorderHandleDirective,
  type ModelingReorder,
} from '../modeling-reorder/modeling-reorder.directive';

@Component({
  selector: 'app-modeling-parameters-list',
  standalone: true,
  imports: [CdkDrag, ModelingReorderDirective, ModelingReorderHandleDirective],
  templateUrl: './modeling-parameters-list.component.html',
  styleUrl: './modeling-parameters-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingParametersListComponent {
  readonly reordered = output<ModelingReorder>();
  readonly parameters = input.required<ModelingParameter[]>();
  readonly selectedParameterId = input<string | null>(null);
  readonly editorKind = input<'model' | 'requestBody' | 'response' | 'parameter'>('model');
  readonly searchQuery = input('');
  readonly sortMode = input<ModelingListSortMode>('document');

  readonly selectParameter = output<string>();
  readonly removeParameter = output<string>();
  readonly updateParameter = output<{ id: string; patch: Partial<ModelingParameter> }>();

  protected readonly reorderLocked = computed(() =>
    isModelingListReorderLocked(this.sortMode(), this.searchQuery()),
  );

  protected parameterKeys(): string[] {
    return this.visibleParameters().map((parameter) => parameter.id);
  }

  protected visibleParameters(): ModelingParameter[] {
    return sortModelingListItems(this.filteredParameters(), (param) => param.name, this.sortMode());
  }

  private filteredParameters(): ModelingParameter[] {
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) {
      return this.parameters();
    }
    return this.parameters().filter((param) => {
      const name = param.name.toLowerCase();
      const id = param.id.toLowerCase();
      return name.includes(query) || id.includes(query);
    });
  }

  protected isSelected(id: string): boolean {
    return this.editorKind() === 'parameter' && this.selectedParameterId() === id;
  }

  protected selectParameterFromInput(id: string, event: Event): void {
    event.stopPropagation();
    this.selectParameter.emit(id);
  }
}
