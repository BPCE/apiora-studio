import { randomUUID } from 'node:crypto';

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import type { ModelingModel, ModelingParameter } from '@apiora/studio-spec';
import { createEmptyModelingParameter } from '@apiora/studio-spec';

import {
  defaultModelingListSortModes,
  MODELING_LIST_SORT_STORAGE_KEY,
} from '../modeling-list-sort/modeling-list-sort.storage';
import { ModelingExplorerComponent } from './modeling-explorer.component';

const MODEL_ZETA_ID = randomUUID();
const MODEL_ALPHA_ID = randomUUID();
const MODEL_BETA_ID = randomUUID();
const PARAMETER_LIMIT_ID = randomUUID();
const PARAMETER_OFFSET_ID = randomUUID();

const MODELS: ModelingModel[] = [
  {
    id: MODEL_ZETA_ID,
    name: 'Zeta',
    type: 'object',
    shared: false,
    fields: [],
    exemple: '',
  },
  {
    id: MODEL_ALPHA_ID,
    name: 'alpha',
    type: 'object',
    shared: false,
    fields: [],
    exemple: '',
  },
  {
    id: MODEL_BETA_ID,
    name: 'Beta',
    type: 'object',
    shared: false,
    fields: [],
    exemple: '',
  },
];

const PARAMETERS: ModelingParameter[] = [
  { ...createEmptyModelingParameter(), id: PARAMETER_OFFSET_ID, name: 'offset' },
  { ...createEmptyModelingParameter(), id: PARAMETER_LIMIT_ID, name: 'Limit' },
];

const OPEN_FOLDERS = {
  models: true,
  requestBodies: true,
  responses: false,
  parameters: true,
  examples: true,
  errors: false,
};

async function createExplorer() {
  await TestBed.configureTestingModule({
    imports: [ModelingExplorerComponent],
  }).compileComponents();

  const fixture = TestBed.createComponent(ModelingExplorerComponent);
  localStorage.removeItem(MODELING_LIST_SORT_STORAGE_KEY);
  fixture.componentRef.setInput('models', MODELS);
  fixture.componentRef.setInput('parameters', PARAMETERS);
  fixture.componentRef.setInput('folderOpen', OPEN_FOLDERS);
  fixture.componentRef.setInput('componentNames', {
    examples: ['Webhook', 'Payment', 'Invoice'],
  });
  fixture.componentRef.setInput('selectedModelId', MODEL_BETA_ID);
  fixture.componentRef.setInput('editorKind', 'model');
  fixture.componentInstance['sortModes'].set(defaultModelingListSortModes());
  fixture.detectChanges();
  return fixture;
}

function modelNames(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll('.modeling-explorer__model-name')).map(
    (node) => node.textContent?.trim() ?? '',
  );
}

function parameterNames(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll('.modeling-parameters-list__name')).map(
    (node) => (node as HTMLInputElement).value,
  );
}

function componentNames(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll('.component-row span')).map(
    (node) => node.textContent?.trim() ?? '',
  );
}

describe('ModelingExplorerComponent list sorting', () => {
  it('keeps YAML declaration order by default and sorts A–Z / Z–A without mutating inputs', async () => {
    const fixture = await createExplorer();
    const inputModels = MODELS.map((model) => model.name);

    expect(modelNames(fixture.nativeElement)).toEqual(['Zeta', 'alpha', 'Beta']);

    fixture.componentInstance['setSortMode']('models', 'asc');
    fixture.detectChanges();
    expect(modelNames(fixture.nativeElement)).toEqual(['alpha', 'Beta', 'Zeta']);
    expect(MODELS.map((model) => model.name)).toEqual(inputModels);

    fixture.componentInstance['setSortMode']('models', 'desc');
    fixture.detectChanges();
    expect(modelNames(fixture.nativeElement)).toEqual(['Zeta', 'Beta', 'alpha']);
  });

  it('applies search before alphabetical sorting', async () => {
    const fixture = await createExplorer();
    fixture.componentRef.setInput('searchQuery', 'et');
    fixture.componentInstance['setSortMode']('models', 'asc');
    fixture.detectChanges();
    expect(modelNames(fixture.nativeElement)).toEqual(['Beta', 'Zeta']);
  });

  it('preserves the selected model when changing sort mode', async () => {
    const fixture = await createExplorer();
    fixture.componentInstance['setSortMode']('models', 'asc');
    fixture.detectChanges();

    const active = fixture.nativeElement.querySelector(
      '.modeling-explorer__model-row--active .modeling-explorer__model-name',
    );
    expect(active?.textContent?.trim()).toBe('Beta');
  });

  it('disables drag-and-drop while alphabetical sorting is active', async () => {
    const fixture = await createExplorer();
    const reorder = vi.fn();
    fixture.componentInstance.reorderModel.subscribe(reorder);

    expect(fixture.componentInstance['modelsReorderLocked']()).toBe(false);

    fixture.componentInstance['setSortMode']('models', 'asc');
    fixture.detectChanges();

    expect(fixture.componentInstance['modelsReorderLocked']()).toBe(true);

    const handle = fixture.nativeElement.querySelector(
      'button[aria-label^="Reorder"]',
    ) as HTMLButtonElement;
    handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    );
    expect(reorder).not.toHaveBeenCalled();
  });

  it('persists sort preference locally without emitting reorder side effects', async () => {
    const fixture = await createExplorer();
    const reorderModel = vi.fn();
    const reorderParameter = vi.fn();
    const reorderComponent = vi.fn();
    fixture.componentInstance.reorderModel.subscribe(reorderModel);
    fixture.componentInstance.reorderParameter.subscribe(reorderParameter);
    fixture.componentInstance.reorderComponent.subscribe(reorderComponent);

    const parameterSnapshot = PARAMETERS.map((parameter) => parameter.name);
    const exampleSnapshot = ['Webhook', 'Payment', 'Invoice'];

    fixture.componentInstance['setSortMode']('models', 'asc');
    fixture.componentInstance['setSortMode']('parameters', 'asc');
    fixture.componentInstance['setSortMode']('examples', 'asc');
    fixture.detectChanges();

    expect(modelNames(fixture.nativeElement)).toEqual(['alpha', 'Beta', 'Zeta']);
    expect(parameterNames(fixture.nativeElement)).toEqual(['Limit', 'offset']);
    expect(componentNames(fixture.nativeElement)).toEqual(['Invoice', 'Payment', 'Webhook']);
    expect(PARAMETERS.map((parameter) => parameter.name)).toEqual(parameterSnapshot);
    expect(exampleSnapshot).toEqual(['Webhook', 'Payment', 'Invoice']);
    expect(JSON.parse(localStorage.getItem(MODELING_LIST_SORT_STORAGE_KEY) ?? '{}')).toMatchObject({
      models: 'asc',
      parameters: 'asc',
      examples: 'asc',
    });
    expect(reorderModel).not.toHaveBeenCalled();
    expect(reorderParameter).not.toHaveBeenCalled();
    expect(reorderComponent).not.toHaveBeenCalled();
  });
});
