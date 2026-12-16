import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { vi } from 'vitest';

import { ModelingFieldDetailModalService } from '../modeling-field-detail-modal/modeling-field-detail-modal.service';
import { ModelingFieldRowComponent } from './modeling-field-row.component';

import {
  createEmptySchemaEntryField,
  createEmptyModelingField,
  normalizeModelingField,
  type ModelingField,
} from '@apiora/studio-spec';

import { ModelingSchemaRefPickerService } from '../modeling-schema-ref-picker/modeling-schema-ref-picker.service';
import { ModelingTypeMenuService } from '../modeling-type-menu/modeling-type-menu.service';
import { ModelingFieldsTreeComponent } from './modeling-fields-tree.component';

describe('ModelingFieldsTreeComponent', () => {
  it('creates an anonymous nested composition and exposes its child action', async () => {
    await TestBed.configureTestingModule({
      imports: [ModelingFieldsTreeComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(ModelingFieldsTreeComponent);
    let fields: ModelingField[] = [createEmptySchemaEntryField()];
    fixture.componentRef.setInput('fields', fields);
    fixture.componentRef.setInput('modelType', 'allOf');
    fixture.componentInstance.fieldsChange.subscribe((value) => {
      fields = value;
      fixture.componentRef.setInput('fields', value);
    });
    fixture.detectChanges();
    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.field-row__schema-type .field-row__type-segment',
    );
    trigger.click();
    TestBed.inject(ModelingTypeMenuService).select('oneOf');
    fixture.detectChanges();
    expect(fields[0]).toMatchObject({ name: '', type: 'oneOf', isSchema: true });
    const add: HTMLButtonElement = fixture.nativeElement.querySelector(
      '[title="Add child schema or property"]',
    );
    add.click();
    fixture.detectChanges();
    expect(fields[0]?.children?.[0]).toMatchObject({ name: '', type: 'object', isSchema: true });
  });

  it('renders an array model without an editable structural name', async () => {
    await TestBed.configureTestingModule({
      imports: [ModelingFieldsTreeComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(ModelingFieldsTreeComponent);
    fixture.componentRef.setInput('modelType', 'array');
    fixture.componentRef.setInput('fields', [
      {
        ...createEmptySchemaEntryField(),
        name: 'items',
        type: 'array',
        expanded: true,
        children: [{ ...createEmptySchemaEntryField(), name: 'items', type: 'number' }],
      },
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.field-row__structural-name')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('array[number]');
    expect(fixture.nativeElement.querySelector('input.field-row__name')).toBeNull();
  });
});

describe('array presentation and structural items', () => {
  it.each(['string', 'integer', 'number', 'boolean', 'model'] as const)(
    'renders %s items on one row and edits the item independently',
    async (type) => {
      await TestBed.configureTestingModule({
        imports: [ModelingFieldsTreeComponent],
      }).compileComponents();
      const fixture = TestBed.createComponent(ModelingFieldsTreeComponent);
      const item = {
        ...createEmptySchemaEntryField(),
        type,
        name: 'items',
        schemaRef: '#/components/schemas/User',
        description: 'Item metadata',
      };
      const array = {
        ...createEmptySchemaEntryField(),
        isSchema: false,
        name: 'users',
        type: 'array' as const,
        expanded: true,
        description: 'Array metadata',
        fieldExtras: { minItems: 2, uniqueItems: true },
        children: [item],
      };
      fixture.componentRef.setInput('fields', [array]);
      const changed = vi.fn();
      fixture.componentInstance.fieldsChange.subscribe(changed);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('app-modeling-field-row')).toHaveLength(1);
      expect(fixture.nativeElement.querySelector('.field-row__caret')).toBeNull();
      expect(changed).not.toHaveBeenCalled();
      const itemsDetails: HTMLButtonElement =
        fixture.nativeElement.querySelector('[title="Array details"]');
      itemsDetails.click();
      const modal = TestBed.inject(ModelingFieldDetailModalService);
      expect(modal.state()).toMatchObject({
        arrayItem: false,
        field: { id: array.id, description: 'Array metadata' },
      });
      modal.patchField({ description: 'Updated item metadata' }, 1);
      modal.save();
      expect(changed).toHaveBeenLastCalledWith([
        {
          ...array,
          children: [{ ...normalizeModelingField(item), description: 'Updated item metadata' }],
        },
      ]);
      const arrayDetails: HTMLButtonElement =
        fixture.nativeElement.querySelector('[title="Array details"]');
      arrayDetails.click();
      expect(modal.state()).toMatchObject({
        arrayItem: false,
        field: { id: array.id, fieldExtras: { minItems: 2, uniqueItems: true } },
      });
    },
  );

  it.each(['object', 'array', 'allOf', 'oneOf', 'anyOf'] as const)(
    'retains recursive editing of %s items without a structural delete button',
    async (type) => {
      await TestBed.configureTestingModule({
        imports: [ModelingFieldsTreeComponent],
      }).compileComponents();
      const fixture = TestBed.createComponent(ModelingFieldsTreeComponent);
      fixture.componentRef.setInput('fields', [
        {
          ...createEmptySchemaEntryField(),
          type: 'array',
          expanded: true,
          children: [{ ...createEmptySchemaEntryField(), type, name: 'items' }],
        },
      ]);
      fixture.detectChanges();
      const rows = fixture.nativeElement.querySelectorAll('app-modeling-field-row');
      expect(rows).toHaveLength(2);
      expect(rows[1].querySelector('.field-row__icon-btn--danger')).toBeNull();
      expect(fixture.nativeElement.querySelector('.field-row__caret')).not.toBeNull();
    },
  );

  it.each(['2.0', '3.0.3', '3.1.0'])(
    'rejects structural item removal for OAS %s, including array roots',
    async (specVersion) => {
      await TestBed.configureTestingModule({
        imports: [ModelingFieldsTreeComponent],
      }).compileComponents();
      const fixture = TestBed.createComponent(ModelingFieldsTreeComponent);
      fixture.componentRef.setInput('specVersion', specVersion);
      fixture.componentRef.setInput('fields', [
        {
          ...createEmptySchemaEntryField(),
          type: 'array',
          expanded: true,
          children: [createEmptySchemaEntryField()],
        },
      ]);
      const changed = vi.fn();
      fixture.componentInstance.fieldsChange.subscribe(changed);
      fixture.detectChanges();
      const rows = fixture.debugElement.queryAll(By.directive(ModelingFieldRowComponent));
      rows[1]?.componentInstance.removeField.emit('0-child-0');
      expect(changed).not.toHaveBeenCalled();
      fixture.componentRef.setInput('modelType', 'array');
      fixture.detectChanges();
      rows[0]?.componentInstance.removeField.emit('0');
      expect(changed).not.toHaveBeenCalled();
    },
  );
});

it('renders an opaque schema as read-only and refuses direct edit/removal events', async () => {
  await TestBed.configureTestingModule({
    imports: [ModelingFieldsTreeComponent],
  }).compileComponents();
  const fixture = TestBed.createComponent(ModelingFieldsTreeComponent);
  fixture.componentRef.setInput('fields', [
    { ...createEmptySchemaEntryField(), type: 'string', name: 'union', unsupported: true },
  ]);
  const changed = vi.fn();
  fixture.componentInstance.fieldsChange.subscribe(changed);
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Unsupported schema (Code Editor)');
  expect(fixture.nativeElement.querySelector('input.field-row__name')).toBeNull();
  expect(fixture.nativeElement.querySelector('.field-row__icon-btn--danger')).toBeNull();
  const row = fixture.debugElement.query(By.directive(ModelingFieldRowComponent));
  row.componentInstance.fieldChange.emit({ fieldId: '0', patch: { type: 'number' } });
  row.componentInstance.removeField.emit('0');
  expect(changed).not.toHaveBeenCalled();
});

it('refuses empty and colliding property renames without emitting a mutation', async () => {
  await TestBed.configureTestingModule({
    imports: [ModelingFieldsTreeComponent],
  }).compileComponents();
  const fixture = TestBed.createComponent(ModelingFieldsTreeComponent);
  fixture.componentRef.setInput('fields', [
    { ...createEmptySchemaEntryField(), name: 'label' },
    { ...createEmptySchemaEntryField(), name: 'untouched' },
  ]);
  const changed = vi.fn();
  fixture.componentInstance.fieldsChange.subscribe(changed);
  fixture.detectChanges();
  const row = fixture.debugElement.query(By.directive(ModelingFieldRowComponent));
  row.componentInstance.fieldChange.emit({ fieldId: '0', patch: { name: '' } });
  row.componentInstance.fieldChange.emit({ fieldId: '0', patch: { name: 'untouched' } });
  expect(changed).not.toHaveBeenCalled();
});

describe('inline type segments', () => {
  async function createReferenceArray(version = '3.0.3') {
    await TestBed.configureTestingModule({
      imports: [ModelingFieldRowComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(ModelingFieldRowComponent);
    const schemaRef = `${version === '2.0' ? '#/definitions/' : '#/components/schemas/'}Product`;
    const item = {
      ...createEmptyModelingField(),
      type: 'model' as const,
      schemaRef,
      name: 'items',
    };
    const field = {
      ...createEmptyModelingField(),
      name: 'products',
      type: 'array' as const,
      children: [item],
      fieldExtras: { minItems: 2, 'x-owner': 'Payments' },
    };
    fixture.componentRef.setInput('field', field);
    fixture.componentRef.setInput('fieldId', '0');
    fixture.componentRef.setInput('reorderable', false);
    fixture.componentRef.setInput('specVersion', version);
    const changes: { fieldId: string; patch: Partial<ModelingField> }[] = [];
    fixture.componentInstance.fieldChange.subscribe((change) => changes.push(change));
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector(
      '[aria-label="Change type of items at depth 1: Product"]',
    );
    return {
      fixture,
      field,
      button,
      changes,
      picker: TestBed.inject(ModelingSchemaRefPickerService),
    };
  }

  it.each(['2.0', '3.0.3', '3.1.0'])(
    'emits only a native reference patch for the chosen item in OAS %s',
    async (version) => {
      const { button, changes, picker, field } = await createReferenceArray(version);
      button.click();
      expect(TestBed.inject(ModelingTypeMenuService).state().open).toBe(true);
      expect(picker.state().open).toBe(false);
      expect(changes).toEqual([]);
      TestBed.inject(ModelingTypeMenuService).select('model');
      expect(picker.state().pasteValue).toBe(field.children[0]?.schemaRef);
      expect(changes).toEqual([]);
      picker.selectFromList('#/components/schemas/Customer');
      picker.apply();
      expect(changes).toEqual([
        {
          fieldId: '0-child-0',
          patch: {
            schemaRef: `${version === '2.0' ? '#/definitions/' : '#/components/schemas/'}Customer`,
          },
        },
      ]);
      expect(field.fieldExtras).toEqual({ minItems: 2, 'x-owner': 'Payments' });
      expect(field.children[0]?.schemaRef).toContain('Product');
    },
  );

  it('does not emit for a cancelled picker or the reference already selected', async () => {
    const { button, changes, picker } = await createReferenceArray();
    button.click();
    TestBed.inject(ModelingTypeMenuService).close();
    expect(changes).toEqual([]);
    expect(picker.state().open).toBe(false);
    button.click();
    TestBed.inject(ModelingTypeMenuService).select('model');
    picker.cancel();
    button.click();
    TestBed.inject(ModelingTypeMenuService).select('model');
    picker.selectFromList('#/components/schemas/Product');
    picker.apply();
    expect(changes).toEqual([]);
  });

  it('refuses a stale positional target after the row moves while its picker is open', async () => {
    const { fixture, button, changes, picker } = await createReferenceArray();
    button.click();
    TestBed.inject(ModelingTypeMenuService).select('model');
    fixture.componentRef.setInput('fieldId', '1');
    fixture.detectChanges();
    picker.selectFromList('#/components/schemas/Customer');
    picker.apply();
    expect(changes).toEqual([]);
  });

  it('uses the latest child metadata when a type menu remains open across a concurrent edit', async () => {
    const { fixture, field, changes } = await createReferenceArray();
    const child = { ...createEmptyModelingField(), name: 'id', description: 'Original annotation' };
    const item = {
      ...field.children[0],
      type: 'object' as const,
      schemaRef: undefined,
      children: [child],
    };
    fixture.componentRef.setInput('field', { ...field, children: [item] });
    fixture.detectChanges();
    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector(
      '[aria-label="Change type of items at depth 1: object"]',
    );
    trigger.click();
    fixture.componentRef.setInput('field', {
      ...field,
      children: [{ ...item, children: [{ ...child, description: 'Latest annotation' }] }],
    });
    fixture.detectChanges();
    TestBed.inject(ModelingTypeMenuService).select('allOf');
    expect(changes).toHaveLength(1);
    expect(changes[0]?.patch.children?.[0]).toMatchObject({
      id: child.id,
      description: 'Latest annotation',
      isSchema: true,
    });
  });
});
