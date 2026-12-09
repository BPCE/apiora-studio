import type { ModelingField } from '@apiora/studio-spec';
import { describe, expect, it } from 'vitest';

import {
  createEmptyModelingField,
  createEmptyModelingParameter,
  normalizeModelingField,
} from '@apiora/studio-spec';

import { ModelingFieldDetailModalService } from './modeling-field-detail-modal.service';

describe('ModelingFieldDetailModalService', () => {
  it('keeps parameter edits as draft until save', () => {
    const service = new ModelingFieldDetailModalService();
    const parameter = createEmptyModelingParameter();
    parameter.id = 'param-1';
    parameter.name = 'limit';

    const patches: Array<{ id: string; patch: Partial<typeof parameter> }> = [];
    service.openParameter(parameter, (patch) => {
      const state = service.state();
      if (state.open && state.mode === 'parameter') {
        patches.push({ id: state.entityId, patch });
      }
    });

    service.patchParameter({ description: 'Page size' });
    expect(patches).toEqual([]);
    expect(service.state()).toMatchObject({
      open: true,
      parameter: { description: 'Page size' },
    });

    service.save();
    expect(patches).toEqual([{ id: 'param-1', patch: { description: 'Page size' } }]);
    expect(service.state().open).toBe(false);
  });

  it('discards draft field edits when closed without save', () => {
    const service = new ModelingFieldDetailModalService();
    const field = normalizeModelingField({
      ...createEmptyModelingField(),
      id: 'field-1',
      name: 'email',
      description: 'Primary email',
    });
    const fieldPatches: Partial<typeof field>[] = [];
    service.openField(field, (patch) => {
      fieldPatches.push(patch);
    });

    service.patchField({ description: 'Work email' });
    service.close();

    expect(fieldPatches).toEqual([]);
    expect(service.state().open).toBe(false);
  });

  it('syncs open field and parameter snapshots without emitting patches', () => {
    const service = new ModelingFieldDetailModalService();
    const field = normalizeModelingField({
      ...createEmptyModelingField(),
      id: 'field-1',
      name: 'email',
      description: 'Primary email',
    });
    const fieldPatches: Partial<typeof field>[] = [];
    service.openField(field, (patch) => {
      fieldPatches.push(patch);
    });

    service.syncField(
      normalizeModelingField({
        ...field,
        name: 'workEmail',
        description: 'Work email',
      }),
    );

    expect(service.state()).toMatchObject({
      open: true,
      mode: 'field',
      field: { name: 'workEmail', description: 'Work email' },
    });
    expect(fieldPatches).toEqual([]);

    const parameter = createEmptyModelingParameter();
    parameter.id = 'param-2';
    parameter.name = 'offset';
    const parameterPatches: Partial<typeof parameter>[] = [];
    service.openParameter(parameter, (patch) => {
      parameterPatches.push(patch);
    });

    service.syncParameter({
      ...parameter,
      name: 'pageOffset',
      required: true,
    });

    expect(service.state()).toMatchObject({
      open: true,
      mode: 'parameter',
      parameter: { name: 'pageOffset', required: true },
    });
    expect(parameterPatches).toEqual([]);
  });

  it('skips syncParameter when snapshot is unchanged', () => {
    const service = new ModelingFieldDetailModalService();
    const parameter = createEmptyModelingParameter();
    parameter.id = 'param-2';
    parameter.name = 'offset';

    service.openParameter(parameter, () => undefined);
    const before = service.state();

    service.syncParameter({ ...parameter, name: 'offset' });

    expect(service.state()).toBe(before);
  });

  it('syncs field when only scalar metadata changes', () => {
    const service = new ModelingFieldDetailModalService();
    const field = normalizeModelingField({
      ...createEmptyModelingField(),
      id: 'field-1',
      name: 'email',
      format: '',
    });
    service.openField(field, () => undefined);

    service.syncField(
      normalizeModelingField({
        ...field,
        format: 'email',
      }),
    );

    expect(service.state()).toMatchObject({
      open: true,
      mode: 'field',
      field: { format: 'email' },
    });
  });

  it('skips syncField when normalized snapshot is unchanged', () => {
    const service = new ModelingFieldDetailModalService();
    const field = normalizeModelingField({
      ...createEmptyModelingField(),
      id: 'field-1',
      name: 'email',
      format: 'uuid',
    });
    service.openField(field, () => undefined);
    const before = service.state();

    service.syncField({ ...field, format: 'uuid' });

    expect(service.state()).toBe(before);
  });

  it('closes and clears handlers without saving', () => {
    const service = new ModelingFieldDetailModalService();
    const parameter = createEmptyModelingParameter();
    let patchCount = 0;
    service.openParameter(parameter, () => {
      patchCount += 1;
    });

    service.patchParameter({ description: 'draft' });
    service.close();
    service.patchParameter({ description: 'ignored' });

    expect(service.state().open).toBe(false);
    expect(patchCount).toBe(0);
  });
});

it('commits array and item drafts once and keeps them separate', () => {
  const service = new ModelingFieldDetailModalService();
  const item = {
    ...createEmptyModelingField(),
    name: 'items',
    minLength: '2',
    fieldExtras: { 'x-item': 'kept' },
  };
  const array = {
    ...createEmptyModelingField(),
    name: 'tags',
    type: 'array' as const,
    fieldExtras: { minItems: 1, 'x-array': 'kept' },
    children: [item],
  };
  const patches: Partial<ModelingField>[] = [];
  service.openField(array, (patch) => patches.push(patch));
  service.patchField({ fieldExtras: { ...array.fieldExtras, minItems: 3 } });
  service.patchField({ minLength: '5', description: 'Item description' }, 1);
  expect(patches).toEqual([]);
  expect(array.children[0].minLength).toBe('2');
  service.save();
  expect(patches).toHaveLength(1);
  expect(patches[0]).toMatchObject({
    fieldExtras: { minItems: 3, 'x-array': 'kept' },
    children: [
      {
        id: item.id,
        minLength: '5',
        description: 'Item description',
        fieldExtras: { 'x-item': 'kept' },
      },
    ],
  });
});

it('discards all array levels and resets section navigation when cancelled', () => {
  const service = new ModelingFieldDetailModalService();
  const array = {
    ...createEmptyModelingField(),
    name: 'tags',
    type: 'array' as const,
    children: [{ ...createEmptyModelingField(), name: 'items' }],
  };
  const patches: Partial<ModelingField>[] = [];
  service.openField(array, (patch) => patches.push(patch));
  service.itemDepth.set(1);
  service.patchField({ description: 'Unsaved' }, 1);
  service.close();
  expect(patches).toEqual([]);
  service.openField(array, (patch) => patches.push(patch));
  expect(service.itemDepth()).toBe(0);
  service.save();
  expect(patches).toEqual([]);
});

it('prevents saving an unresolved item reference or an array without items', () => {
  const service = new ModelingFieldDetailModalService();
  const item = { ...createEmptyModelingField(), name: 'items', type: 'model' as const };
  const array = { ...createEmptyModelingField(), type: 'array' as const, children: [item] };
  const patches: Partial<ModelingField>[] = [];
  service.openField(array, (patch) => patches.push(patch));
  expect(service.canSave()).toBe(false);
  service.save();
  expect(patches).toEqual([]);
  expect(service.state().open).toBe(true);
  service.patchField({ schemaRef: '#/components/schemas/Product' }, 1);
  expect(service.canSave()).toBe(true);
  service.patchField({ children: [] });
  expect(service.canSave()).toBe(false);
});
