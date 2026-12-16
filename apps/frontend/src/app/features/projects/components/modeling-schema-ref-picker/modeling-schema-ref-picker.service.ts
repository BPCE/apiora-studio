import { Injectable, signal } from '@angular/core';

import type { ModelingModel } from '@apiora/studio-spec';
import { buildSchemaRefCatalog } from './modeling-schema-ref-picker.data';

interface SchemaRefPickerState {
  open: boolean;
  fieldId: string;
  pasteValue: string;
  searchQuery: string;
}

const CLOSED: SchemaRefPickerState = {
  open: false,
  fieldId: '',
  pasteValue: '',
  searchQuery: '',
};

@Injectable({ providedIn: 'root' })
export class ModelingSchemaRefPickerService {
  readonly state = signal<SchemaRefPickerState>(CLOSED);
  readonly projectModels = signal<ModelingModel[]>([]);
  readonly passthroughSchemaNames = signal<string[]>([]);

  private returnFocus: HTMLElement | null = null;
  private applyHandler: ((ref: string) => void) | null = null;

  setProjectSchemas(
    models: ModelingModel[],
    passthroughSchemas: Record<string, unknown> = {},
  ): void {
    this.projectModels.set(models);
    this.passthroughSchemaNames.set(Object.keys(passthroughSchemas));
  }

  setProjectModels(models: ModelingModel[]): void {
    this.setProjectSchemas(models, {});
  }

  catalog(): ReturnType<typeof buildSchemaRefCatalog> {
    return buildSchemaRefCatalog(this.projectModels(), this.passthroughSchemaNames());
  }

  open(
    fieldId: string,
    schemaRef: string,
    onApply: (ref: string) => void,
    returnFocus: HTMLElement | null = null,
  ): void {
    this.returnFocus = returnFocus;
    this.applyHandler = onApply;
    this.state.set({
      open: true,
      fieldId,
      pasteValue: schemaRef.trim(),
      searchQuery: '',
    });
  }

  updatePasteValue(pasteValue: string): void {
    this.state.update((state) => (state.open ? { ...state, pasteValue } : state));
  }

  updateSearchQuery(searchQuery: string): void {
    this.state.update((state) => (state.open ? { ...state, searchQuery } : state));
  }

  selectFromList(ref: string): void {
    const value = ref.trim();
    if (!value) {
      return;
    }
    this.state.update((state) => (state.open ? { ...state, pasteValue: value } : state));
  }

  apply(): void {
    const state = this.state();
    if (!state.open) {
      return;
    }
    const ref = state.pasteValue.trim();
    if (!ref) {
      return;
    }
    this.applyHandler?.(ref);
    this.close();
  }

  cancel(): void {
    this.close();
  }

  private close(): void {
    this.applyHandler = null;
    this.state.set(CLOSED);
    if (this.returnFocus?.isConnected) this.returnFocus.focus();
    this.returnFocus = null;
  }
}
