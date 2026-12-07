import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { vi } from 'vitest';

import { ModelingFieldDetailModalService } from '../modeling-field-detail-modal/modeling-field-detail-modal.service';
import { ModelingFieldRowComponent } from './modeling-field-row.component';

import { createEmptySchemaEntryField, type ModelingField } from '@apiora/studio-spec';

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
    const trigger: HTMLButtonElement =
      fixture.nativeElement.querySelector('.field-row__schema-type');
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

  it('never displays the items keyword or an editable item name for arrays', async () => {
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
    expect(fixture.nativeElement.textContent).not.toContain('items');
    expect(fixture.nativeElement.textContent).toContain('[number]');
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
      const itemsDetails: HTMLButtonElement = fixture.nativeElement.querySelector(
        '[title="Array items details"]',
      );
      itemsDetails.click();
      const modal = TestBed.inject(ModelingFieldDetailModalService);
      expect(modal.state()).toMatchObject({
        arrayItem: true,
        field: { id: item.id, description: 'Item metadata' },
      });
      modal.patchField({ description: 'Updated item metadata' });
      modal.save();
      expect(changed).toHaveBeenLastCalledWith([
        { ...array, children: [{ ...item, description: 'Updated item metadata' }] },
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
