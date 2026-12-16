import { CdkDrag } from '@angular/cdk/drag-drop';
import { NgClass } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  computed,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import type { ModelingModel, ModelingParameter, OpenApiHttpMethod } from '@apiora/studio-spec';

import { buildLintControlClass } from '../../utils/lint/core/project-lint-control.util';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import {
  isModelingListReorderLocked,
  sortModelingListItems,
  type ModelingListSortMode,
} from '../modeling-list-sort/modeling-list-sort';
import { ModelingListSortMenuComponent } from '../modeling-list-sort/modeling-list-sort-menu.component';
import {
  applyModelingListSortMode,
  readStoredModelingListSortModes,
} from '../modeling-list-sort/modeling-list-sort.storage';
import { ModelingParametersListComponent } from '../modeling-parameters-list/modeling-parameters-list.component';
import { ModelingComponentListComponent } from '../modeling-reorder/modeling-component-list.component';
import {
  ModelingReorderDirective,
  ModelingReorderHandleDirective,
  type ModelingReorder,
} from '../modeling-reorder/modeling-reorder.directive';
import {
  ModelingRouteListComponent,
  type ModelingRouteListItem,
} from '../modeling-route-list/modeling-route-list.component';

export type ModelingExplorerFolderKey =
  | 'models'
  | 'requestBodies'
  | 'responses'
  | 'parameters'
  | 'examples'
  | 'errors';

export const MODELING_EXPLORER_FOLDERS: {
  key: ModelingExplorerFolderKey;
  label: string;
}[] = [
  { key: 'requestBodies', label: 'Requests' },
  { key: 'responses', label: 'Responses' },
  { key: 'parameters', label: 'Parameters' },
  { key: 'examples', label: 'Examples' },
  { key: 'errors', label: 'Errors' },
];

@Component({
  selector: 'app-modeling-explorer',
  standalone: true,
  imports: [
    CdkDrag,
    ModelingReorderDirective,
    ModelingReorderHandleDirective,
    ModelingComponentListComponent,
    ModelingListSortMenuComponent,
    FormsModule,
    NgClass,
    ModelingRouteListComponent,
    ModelingParametersListComponent,
  ],
  templateUrl: './modeling-explorer.component.html',
  styleUrl: './modeling-explorer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingExplorerComponent {
  private readonly injector = inject(Injector);
  private readonly modelNameInput = viewChild<ElementRef<HTMLInputElement>>('modelNameInput');

  protected readonly explorerFolders = MODELING_EXPLORER_FOLDERS;
  protected readonly editingModelId = signal<string | null>(null);
  protected readonly sortModes = signal(readStoredModelingListSortModes());
  private modelNameBeforeEdit = '';

  readonly reorderModel = output<ModelingReorder>();
  readonly reorderParameter = output<ModelingReorder>();
  readonly reorderRoute = output<ModelingReorder>();
  readonly reorderComponent = output<{ category: string; move: ModelingReorder }>();
  readonly componentNames = input<Partial<Record<string, string[]>>>({});
  readonly models = input.required<ModelingModel[]>();
  readonly safetyMessage = input<string | null>(null);
  readonly unsupportedSchemas = input<Record<string, unknown>>({});
  protected readonly unsupportedSchemaNames = computed(() =>
    Object.keys(this.unsupportedSchemas()),
  );
  readonly journeyRoutes = input<ModelingRouteListItem[]>([]);
  readonly projectId = input('');
  readonly parameters = input<ModelingParameter[]>([]);
  readonly selectedModelId = input<string | null>(null);
  readonly selectedRequestBodyKey = input<string | null>(null);
  readonly selectedResponseKey = input<string | null>(null);
  readonly selectedParameterId = input<string | null>(null);
  readonly editorKind = input<'model' | 'requestBody' | 'response' | 'parameter'>('model');
  readonly folderOpen = input.required<Record<ModelingExplorerFolderKey, boolean>>();
  readonly searchQuery = input('');
  readonly requestBodySearchQuery = input('');
  readonly responseSearchQuery = input('');
  readonly parameterSearchQuery = input('');
  readonly lintHighlight = input<{
    fieldId: string;
    severity: LinterSeverityFilter;
  } | null>(null);

  readonly addModel = output<void>();
  readonly selectModel = output<string>();
  readonly removeModel = output<string>();
  readonly updateModelName = output<{ id: string; name: string }>();
  readonly selectRequestBodyRoute = output<string>();
  readonly selectResponseRoute = output<string>();
  readonly addParameter = output<void>();
  readonly selectParameter = output<string>();
  readonly removeParameter = output<string>();
  readonly updateParameter = output<{ id: string; patch: Partial<ModelingParameter> }>();
  readonly toggleFolder = output<ModelingExplorerFolderKey>();
  readonly searchQueryChange = output<string>();
  readonly requestBodySearchQueryChange = output<string>();
  readonly responseSearchQueryChange = output<string>();
  readonly parameterSearchQueryChange = output<string>();

  protected readonly requestBodyMethods: OpenApiHttpMethod[] = ['POST', 'PUT', 'PATCH'];

  protected readonly modelsReorderLocked = computed(
    () =>
      isModelingListReorderLocked(this.sortMode('models'), this.searchQuery()) ||
      !!this.editingModelId(),
  );

  protected modelKeys(): string[] {
    return this.visibleModels().map((model) => model.id);
  }

  protected sortMode(folder: ModelingExplorerFolderKey): ModelingListSortMode {
    return this.sortModes()[folder];
  }

  protected setSortMode(folder: ModelingExplorerFolderKey, mode: ModelingListSortMode): void {
    this.sortModes.update((state) => applyModelingListSortMode(state, folder, mode));
  }

  protected visibleModels(): ModelingModel[] {
    return sortModelingListItems(
      this.filteredModels(),
      (model) => model.name,
      this.sortMode('models'),
    );
  }

  private filteredModels(): ModelingModel[] {
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) {
      return this.models();
    }
    return this.models().filter((model) => {
      const name = model.name.toLowerCase();
      const id = model.id.toLowerCase();
      return name.includes(query) || id.includes(query);
    });
  }

  protected hasJourneyRoutes(): boolean {
    return this.journeyRoutes().length > 0;
  }

  protected isFolderOpen(key: ModelingExplorerFolderKey): boolean {
    return this.folderOpen()[key];
  }

  protected isModelsOpen(): boolean {
    return this.folderOpen()['models'];
  }

  protected folderCaret(open: boolean): string {
    return open ? 'ph-caret-down' : 'ph-caret-right';
  }

  protected isModelSelected(modelId: string): boolean {
    if (this.editorKind() !== 'model' || !this.folderOpen().models) {
      return false;
    }
    const selectedId = this.selectedModelId();
    return !!selectedId && selectedId === modelId;
  }

  protected modelNameFieldId(modelId: string): string {
    return `modeling-model-name-${modelId}`;
  }

  protected lintControlClass(modelId: string): string {
    return buildLintControlClass(
      this.modelNameFieldId(modelId),
      this.lintHighlight(),
      'modeling-explorer',
    );
  }

  protected selectModelRow(modelId: string, event: Event): void {
    const currentRow = event.currentTarget;
    if (!(currentRow instanceof HTMLElement)) {
      this.selectModel.emit(modelId);
      return;
    }

    this.blurOtherModelInputs(currentRow);
    this.selectModel.emit(modelId);
  }

  protected startEditingModel(modelId: string, event: Event): void {
    event.stopPropagation();
    const model = this.models().find((item) => item.id === modelId);
    this.selectModel.emit(modelId);
    if (model) this.renameModel(model);
  }

  renameModel(model: ModelingModel): void {
    this.modelNameBeforeEdit = model.name;
    this.editingModelId.set(model.id);
    afterNextRender(
      () => {
        const input = this.modelNameInput()?.nativeElement;
        if (!input) {
          return;
        }
        input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        input.focus({ preventScroll: true });
        const list = input.closest('.modeling-explorer__list');
        if (this.models()[0]?.id === model.id && list) list.scrollTop = 0;
        input.select();
      },
      { injector: this.injector },
    );
  }

  protected stopEditingModel(): void {
    this.editingModelId.set(null);
  }

  protected handleModelNameKeydown(event: KeyboardEvent, modelId: string): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.updateModelName.emit({ id: modelId, name: this.modelNameBeforeEdit });
      this.editingModelId.set(null);
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      this.editingModelId.set(null);
    }
  }

  private blurOtherModelInputs(currentRow: HTMLElement): void {
    const explorer = currentRow.closest('.modeling-explorer');
    if (!explorer) {
      return;
    }

    for (const input of explorer.querySelectorAll('.modeling-explorer__model-name')) {
      if (input instanceof HTMLInputElement && !currentRow.contains(input)) {
        input.blur();
      }
    }
  }
}
