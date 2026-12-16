import { CdkDrag } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { ToastService } from '@apiora/angular-ui';

import {
  createEmptyModelingField,
  createEmptySchemaEntryField,
  isCombinationFieldType,
  type ModelingField,
  type ModelingModelType,
} from '@apiora/studio-spec';

import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import {
  ModelingReorderDirective,
  type ModelingReorder,
} from '../modeling-reorder/modeling-reorder.directive';
import {
  type ModelingFieldNameEnterEvent,
  ModelingFieldRowComponent,
} from './modeling-field-row.component';
import {
  canInsertModelingSibling,
  insertModelingSiblingAfter,
} from './modeling-fields-tree.insert';
import type { ModelingFieldsReorder } from './modeling-fields-tree.reorder';

@Component({
  selector: 'app-modeling-fields-tree',
  standalone: true,
  imports: [CdkDrag, ModelingReorderDirective, ModelingFieldRowComponent],
  templateUrl: './modeling-fields-tree.component.html',
  styleUrl: './modeling-fields-tree.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingFieldsTreeComponent {
  private readonly toast = inject(ToastService);
  readonly fields = input.required<ModelingField[]>();
  readonly modelType = input<ModelingModelType>('object');
  readonly modelId = input<string | null>(null);
  readonly readOnly = input(false);
  readonly specVersion = input('3.0.3');
  readonly selectedFieldId = input<string | null>(null);
  readonly lintHighlight = input<{
    fieldId: string;
    severity: LinterSeverityFilter;
  } | null>(null);

  readonly fieldsChange = output<ModelingField[]>();
  readonly expansionChange = output<ModelingField[]>();
  readonly selectField = output<string>();
  readonly fieldsReorder = output<ModelingFieldsReorder>();

  protected fieldKeys(): string[] {
    return this.fields().map((field) => field.id);
  }
  protected reorderRoot(event: ModelingReorder): void {
    this.fieldsReorder.emit({ ...event, parentId: null });
  }

  protected modelCombines(): boolean {
    return isCombinationFieldType(this.modelType());
  }

  protected canAddRootField(): boolean {
    if (this.modelType() === 'array') {
      return this.fields().length === 0;
    }
    return true;
  }

  protected addRootField(): void {
    const next = this.createRootField();
    const fields = [...this.fields(), next];
    this.commitFieldsAndFocus(fields, String(fields.length - 1), next.id);
  }

  protected onFieldChange(event: { fieldId: string; patch: Partial<ModelingField> }): void {
    if (event.patch.name !== undefined && !this.canRenameField(event.fieldId, event.patch.name))
      return;
    if (this.findFieldByFieldId(this.fields(), event.fieldId)?.unsupported) return;
    if (
      this.isStructuralItem(event.fieldId) &&
      ('name' in event.patch || 'required' in event.patch)
    )
      return;
    const fields = this.patchFieldTree(this.fields(), event.fieldId, event.patch);
    if (Object.keys(event.patch).every((key) => key === 'expanded'))
      this.expansionChange.emit(fields);
    else this.fieldsChange.emit(fields);
  }

  protected onNameEnter(event: ModelingFieldNameEnterEvent): void {
    if (!this.canRenameField(event.fieldId, event.name)) return;
    const fields = this.patchFieldTree(this.fields(), event.fieldId, { name: event.name });

    if (!canInsertModelingSibling(fields, event.fieldId, this.modelType())) {
      this.fieldsChange.emit(fields);
      return;
    }

    const sibling = this.createSiblingFor(event.fieldId);
    const inserted = insertModelingSiblingAfter(fields, event.fieldId, sibling);
    if (!inserted) {
      this.fieldsChange.emit(fields);
      return;
    }

    this.commitFieldsAndFocus(inserted.fields, inserted.siblingFieldId, sibling.id);
  }

  protected onRemoveField(fieldId: string): void {
    const parentId = this.parentFieldId(fieldId);
    const structuralItem =
      parentId === null
        ? this.modelType() === 'array'
        : this.findFieldByFieldId(this.fields(), parentId)?.type === 'array';
    if (
      this.readOnly() ||
      structuralItem ||
      this.findFieldByFieldId(this.fields(), fieldId)?.unsupported
    )
      return;
    const next = this.removeFieldTree(this.fields(), fieldId);
    if (next.length === 0) {
      this.fieldsChange.emit([createEmptyModelingField()]);
      return;
    }
    this.fieldsChange.emit(next);
  }

  protected onAddChild(fieldId: string): void {
    const parent = this.findFieldByFieldId(this.fields(), fieldId);
    const child = this.createFieldForParent(parent);
    const childIndex = parent?.children?.length ?? 0;
    const fields = this.addChildTree(this.fields(), fieldId, child);
    this.commitFieldsAndFocus(fields, `${fieldId}-child-${childIndex}`, child.id);
  }

  private isStructuralItem(fieldId: string): boolean {
    const parentId = this.parentFieldId(fieldId);
    return parentId === null
      ? this.modelType() === 'array'
      : this.findFieldByFieldId(this.fields(), parentId)?.type === 'array';
  }

  private canRenameField(fieldId: string, name: string): boolean {
    const field = this.findFieldByFieldId(this.fields(), fieldId);
    if (!field || this.isStructuralItem(fieldId)) return false;
    const parentId = this.parentFieldId(fieldId);
    const siblings =
      parentId === null
        ? this.fields()
        : (this.findFieldByFieldId(this.fields(), parentId)?.children ?? []);
    if (
      (field.name.trim() && !name.trim()) ||
      (name.trim() &&
        siblings.some((item) => item.id !== field.id && item.name.trim() === name.trim()))
    ) {
      this.toast.show(
        'Choose a non-empty, unique property name. Use Delete field to remove a property.',
        { variant: 'danger' },
      );
      return false;
    }
    return true;
  }

  private commitFieldsAndFocus(
    fields: ModelingField[],
    treeFieldId: string,
    fieldUuid: string,
  ): void {
    this.fieldsChange.emit(fields);
    this.selectField.emit(treeFieldId);
    this.focusFieldName(fieldUuid);
  }

  private createSiblingFor(fieldId: string): ModelingField {
    const parentFieldId = this.parentFieldId(fieldId);
    if (!parentFieldId) {
      return this.createRootField();
    }

    return this.createFieldForParent(this.findFieldByFieldId(this.fields(), parentFieldId));
  }

  private createRootField(): ModelingField {
    if (isCombinationFieldType(this.modelType())) {
      return createEmptySchemaEntryField();
    }
    if (this.modelType() === 'array') {
      return { ...createEmptyModelingField(), name: 'items' };
    }
    return createEmptyModelingField();
  }

  private createFieldForParent(parent: ModelingField | null): ModelingField {
    if (parent && isCombinationFieldType(parent.type)) {
      return createEmptySchemaEntryField();
    }
    if (parent?.type === 'array') {
      return { ...createEmptyModelingField(), name: 'items' };
    }

    return createEmptyModelingField();
  }

  private focusFieldName(fieldUuid: string): void {
    const modelId = this.modelId();
    if (!modelId) {
      return;
    }

    globalThis.setTimeout(() => {
      const input = document.getElementById(`modeling-field-${modelId}-${fieldUuid}`);
      if (!(input instanceof HTMLInputElement)) {
        return;
      }

      input.focus();
      const length = input.value.length;
      input.setSelectionRange(length, length);
    }, 50);
  }

  private parentFieldId(fieldId: string): string | null {
    const marker = '-child-';
    const index = fieldId.lastIndexOf(marker);
    if (index === -1) {
      return null;
    }

    return fieldId.slice(0, index);
  }

  private findFieldByFieldId(fields: ModelingField[], fieldId: string): ModelingField | null {
    for (let index = 0; index < fields.length; index += 1) {
      const id = String(index);
      if (id === fieldId) {
        return fields[index] ?? null;
      }

      const field = fields[index];
      if (fieldId.startsWith(`${id}-child-`) && field?.children) {
        const childId = fieldId.slice(`${id}-child-`.length);
        const nested = this.findFieldByFieldId(field.children, childId);
        if (nested) {
          return nested;
        }
      }
    }

    return null;
  }

  private patchFieldTree(
    fields: ModelingField[],
    fieldId: string,
    patch: Partial<ModelingField>,
  ): ModelingField[] {
    return fields.map((field, index) => {
      const id = String(index);
      if (id === fieldId) {
        return { ...field, ...patch };
      }
      if (fieldId.startsWith(`${id}-child-`) && field.children) {
        const childId = fieldId.slice(`${id}-child-`.length);
        return {
          ...field,
          children: this.patchFieldTree(field.children, childId, patch),
        };
      }
      return field;
    });
  }

  private removeFieldTree(fields: ModelingField[], fieldId: string): ModelingField[] {
    return fields
      .map((field, index) => {
        const id = String(index);
        if (id === fieldId) {
          return null;
        }
        if (fieldId.startsWith(`${id}-child-`) && field.children) {
          const childId = fieldId.slice(`${id}-child-`.length);
          return {
            ...field,
            children: this.removeFieldTree(field.children, childId),
          };
        }
        return field;
      })
      .filter((field): field is ModelingField => field !== null);
  }

  private addChildTree(
    fields: ModelingField[],
    fieldId: string,
    child: ModelingField,
  ): ModelingField[] {
    return fields.map((field, index) => {
      const id = String(index);
      if (id === fieldId) {
        const children = [...(field.children ?? []), child];
        return { ...field, expanded: true, children };
      }
      if (fieldId.startsWith(`${id}-child-`) && field.children) {
        const childId = fieldId.slice(`${id}-child-`.length);
        return {
          ...field,
          children: this.addChildTree(field.children, childId, child),
        };
      }
      return field;
    });
  }
}
