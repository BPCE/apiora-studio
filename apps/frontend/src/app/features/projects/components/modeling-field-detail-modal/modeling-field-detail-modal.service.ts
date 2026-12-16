import { Injectable, signal } from '@angular/core';

import {
  normalizeModelingField,
  normalizeModelingParameter,
  type ModelingField,
  type ModelingParameter,
} from '@apiora/studio-spec';

export type ModelingDetailModalMode = 'field' | 'parameter';

interface ClosedDetailModalState {
  open: false;
  mode: ModelingDetailModalMode;
  entityId: string;
  field: null;
  parameter: null;
}

interface OpenFieldDetailModalState {
  open: true;
  mode: 'field';
  specVersion: string;
  arrayItem: boolean;
  entityId: string;
  field: ModelingField;
  parameter: null;
}

interface OpenParameterDetailModalState {
  open: true;
  mode: 'parameter';
  entityId: string;
  field: null;
  parameter: ModelingParameter;
}

export type ModelingDetailModalState =
  | ClosedDetailModalState
  | OpenFieldDetailModalState
  | OpenParameterDetailModalState;

const CLOSED: ClosedDetailModalState = {
  open: false,
  mode: 'field',
  entityId: '',
  field: null,
  parameter: null,
};

function modelingFieldsEqual(a: ModelingField, b: ModelingField): boolean {
  const left = normalizeModelingField(a);
  const right = normalizeModelingField(b);
  return JSON.stringify(left) === JSON.stringify(right);
}

function modelingParametersEqual(a: ModelingParameter, b: ModelingParameter): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.type === b.type &&
    a.required === b.required &&
    a.in === b.in &&
    a.description === b.description &&
    a.format === b.format &&
    a.example === b.example
  );
}

@Injectable({ providedIn: 'root' })
export class ModelingFieldDetailModalService {
  readonly state = signal<ModelingDetailModalState>(CLOSED);
  readonly itemDepth = signal(0);

  private fieldPatchHandler: ((patch: Partial<ModelingField>) => void) | null = null;
  private parameterPatchHandler: ((patch: Partial<ModelingParameter>) => void) | null = null;
  private fieldBaseline: ModelingField | null = null;
  private parameterBaseline: ModelingParameter | null = null;

  openField(
    field: ModelingField,
    onPatch: (patch: Partial<ModelingField>) => void,
    arrayItem = false,
    specVersion = '3.0.3',
  ): void {
    this.itemDepth.set(0);
    this.parameterPatchHandler = null;
    this.parameterBaseline = null;
    this.fieldPatchHandler = onPatch;
    const normalized = normalizeModelingField(field);
    this.fieldBaseline = structuredClone(normalized);
    this.state.set({
      open: true,
      mode: 'field',
      arrayItem,
      specVersion,
      entityId: normalized.id,
      field: normalized,
      parameter: null,
    });
  }

  openParameter(
    parameter: ModelingParameter,
    onPatch: (patch: Partial<ModelingParameter>) => void,
  ): void {
    this.itemDepth.set(0);
    this.fieldPatchHandler = null;
    this.fieldBaseline = null;
    this.parameterPatchHandler = onPatch;
    const normalized = normalizeModelingParameter(parameter);
    this.parameterBaseline = structuredClone(normalized);
    this.state.set({
      open: true,
      mode: 'parameter',
      entityId: normalized.id,
      field: null,
      parameter: normalized,
    });
  }

  /** Draft-only: does not persist until `save()`. */
  patchField(patch: Partial<ModelingField>, itemDepth = 0): void {
    const current = this.state();
    if (!current.open || current.mode !== 'field' || !current.field) {
      return;
    }

    this.state.set({
      ...current,
      field: patchItemDraft(current.field, patch, itemDepth),
    });
  }

  /** Draft-only: does not persist until `save()`. */
  patchParameter(patch: Partial<ModelingParameter>): void {
    const current = this.state();
    if (!current.open || current.mode !== 'parameter' || !current.parameter) {
      return;
    }

    this.state.set({
      ...current,
      parameter: normalizeModelingParameter({ ...current.parameter, ...patch }),
    });
  }

  canSave(): boolean {
    const current = this.state();
    return current.open && (current.mode === 'parameter' || validFieldDraft(current.field));
  }

  save(): void {
    const current = this.state();
    if (!current.open || !this.canSave()) {
      return;
    }

    if (current.mode === 'field' && current.field) {
      const patch = diffModelingField(this.fieldBaseline, current.field);
      if (Object.keys(patch).length > 0) {
        this.fieldPatchHandler?.(patch);
      }
    } else if (current.mode === 'parameter' && current.parameter) {
      const patch = diffModelingParameter(this.parameterBaseline, current.parameter);
      if (Object.keys(patch).length > 0) {
        this.parameterPatchHandler?.(patch);
      }
    }

    this.close();
  }

  syncField(field: ModelingField): void {
    const current = this.state();
    if (!current.open || current.mode !== 'field') {
      return;
    }

    const normalized = normalizeModelingField(field);
    if (current.field && modelingFieldsEqual(normalized, current.field)) {
      return;
    }

    if (
      this.fieldBaseline &&
      current.field &&
      !modelingFieldsEqual(this.fieldBaseline, current.field)
    ) {
      return;
    }

    this.fieldBaseline = structuredClone(normalized);
    this.state.set({
      ...current,
      field: normalized,
    });
  }

  syncParameter(parameter: ModelingParameter): void {
    const current = this.state();
    if (!current.open || current.mode !== 'parameter') {
      return;
    }

    const normalized = normalizeModelingParameter(parameter);
    if (current.parameter && modelingParametersEqual(normalized, current.parameter)) {
      return;
    }

    if (
      this.parameterBaseline &&
      current.parameter &&
      !modelingParametersEqual(this.parameterBaseline, current.parameter)
    ) {
      return;
    }

    this.parameterBaseline = structuredClone(normalized);
    this.state.set({
      ...current,
      parameter: normalized,
    });
  }

  close(): void {
    this.itemDepth.set(0);
    this.fieldPatchHandler = null;
    this.parameterPatchHandler = null;
    this.fieldBaseline = null;
    this.parameterBaseline = null;
    this.state.set(CLOSED);
  }
}

function diffModelingField(
  baseline: ModelingField | null,
  draft: ModelingField,
): Partial<ModelingField> {
  if (!baseline) {
    const { id: _id, ...rest } = draft;
    return rest;
  }

  const patch: Partial<ModelingField> = {};
  const keys = new Set([...Object.keys(baseline), ...Object.keys(draft)]) as Set<
    Extract<keyof ModelingField, string>
  >;
  for (const key of keys) {
    if (key === 'id') {
      continue;
    }
    if (JSON.stringify(baseline[key]) !== JSON.stringify(draft[key])) {
      (patch as Record<string, unknown>)[key] = draft[key];
    }
  }
  return patch;
}

function diffModelingParameter(
  baseline: ModelingParameter | null,
  draft: ModelingParameter,
): Partial<ModelingParameter> {
  if (!baseline) {
    const { id: _id, ...rest } = draft;
    return rest;
  }

  const patch: Partial<ModelingParameter> = {};
  const keys: (keyof ModelingParameter)[] = [
    'name',
    'type',
    'required',
    'in',
    'description',
    'format',
    'example',
  ];
  for (const key of keys) {
    if (baseline[key] !== draft[key]) {
      (patch as Record<string, unknown>)[key] = draft[key];
    }
  }
  return patch;
}

/** Copy only draft ancestors, retaining native schema provenance and stable identities. */
function patchItemDraft(
  field: ModelingField,
  patch: Partial<ModelingField>,
  depth: number,
): ModelingField {
  if (!depth) return normalizeModelingField({ ...field, ...patch });
  if (field.type !== 'array' || !field.children?.[0] || field.children[0].unsupported) return field;
  return {
    ...field,
    children: [patchItemDraft(field.children[0], patch, depth - 1), ...field.children.slice(1)],
  };
}

function validFieldDraft(field: ModelingField): boolean {
  if (field.unsupported) return true;
  if (field.type === 'model' && !field.schemaRef?.trim()) return false;
  if (field.type === 'array' && field.children?.length !== 1) return false;
  return (field.children ?? []).every(validFieldDraft);
}
