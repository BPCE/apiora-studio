import { TestBed } from '@angular/core/testing';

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
