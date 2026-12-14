import type { ModelingExplorerFolderKey } from '../modeling-explorer/modeling-explorer.component';
import { isModelingListSortMode, type ModelingListSortMode } from './modeling-list-sort';

export const MODELING_LIST_SORT_STORAGE_KEY = 'Apiora-modeling-explorer-sort-v1';

export const MODELING_LIST_SORT_FOLDER_KEYS: readonly ModelingExplorerFolderKey[] = [
  'models',
  'requestBodies',
  'responses',
  'parameters',
  'examples',
  'errors',
] as const;

export type ModelingListSortModes = Record<ModelingExplorerFolderKey, ModelingListSortMode>;

export function defaultModelingListSortModes(): ModelingListSortModes {
  return {
    models: 'document',
    requestBodies: 'document',
    responses: 'document',
    parameters: 'document',
    examples: 'document',
    errors: 'document',
  };
}

export function readStoredModelingListSortModes(): ModelingListSortModes {
  const defaults = defaultModelingListSortModes();

  try {
    const raw = localStorage.getItem(MODELING_LIST_SORT_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaults;
    }

    const record = parsed as Record<string, unknown>;
    const next = { ...defaults };

    for (const key of MODELING_LIST_SORT_FOLDER_KEYS) {
      const value = record[key];
      if (isModelingListSortMode(value)) {
        next[key] = value;
      }
    }

    return next;
  } catch {
    return defaults;
  }
}

export function storeModelingListSortModes(modes: ModelingListSortModes): void {
  try {
    localStorage.setItem(MODELING_LIST_SORT_STORAGE_KEY, JSON.stringify(modes));
  } catch {
    /* ignore storage errors */
  }
}

export function applyModelingListSortMode(
  modes: ModelingListSortModes,
  folder: ModelingExplorerFolderKey,
  mode: ModelingListSortMode,
): ModelingListSortModes {
  if (modes[folder] === mode) {
    return modes;
  }
  const next = { ...modes, [folder]: mode };
  storeModelingListSortModes(next);
  return next;
}
