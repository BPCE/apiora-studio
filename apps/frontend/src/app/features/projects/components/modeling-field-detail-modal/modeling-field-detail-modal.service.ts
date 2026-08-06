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

  private fieldPatchHandler: ((patch: Partial<ModelingField>) => void) | null = null;
  private parameterPatchHandler: ((patch: Partial<ModelingParameter>) => void) | null = null;

  openField(
    field: ModelingField,
    onPatch: (patch: Partial<ModelingField>) => void,
  ): void {
    this.parameterPatchHandler = null;
    this.fieldPatchHandler = onPatch;
    const normalized = normalizeModelingField(field);
    this.state.set({
      open: true,
      mode: 'field',
      entityId: normalized.id,
      field: normalized,
      parameter: null,
    });
  }

  openParameter(
    parameter: ModelingParameter,
    onPatch: (patch: Partial<ModelingParameter>) => void,
  ): void {
    this.fieldPatchHandler = null;
    this.parameterPatchHandler = onPatch;
    const normalized = normalizeModelingParameter(parameter);
    this.state.set({
      open: true,
      mode: 'parameter',
      entityId: normalized.id,
      field: null,
      parameter: normalized,
    });
  }

  patchField(patch: Partial<ModelingField>): void {
    const current = this.state();
    if (!current.open || current.mode !== 'field' || !current.field) {
      return;
    }

    this.state.set({
      ...current,
      field: normalizeModelingField({ ...current.field, ...patch }),
    });
    this.fieldPatchHandler?.(patch);
  }

  patchParameter(patch: Partial<ModelingParameter>): void {
    const current = this.state();
    if (!current.open || current.mode !== 'parameter' || !current.parameter) {
      return;
    }

    this.state.set({
      ...current,
      parameter: normalizeModelingParameter({ ...current.parameter, ...patch }),
    });
    this.parameterPatchHandler?.(patch);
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

    this.state.set({
      ...current,
      parameter: normalized,
    });
  }

  close(): void {
    this.fieldPatchHandler = null;
    this.parameterPatchHandler = null;
    this.state.set(CLOSED);
  }
}
