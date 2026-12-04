import { CdkDrag } from '@angular/cdk/drag-drop';
import { NgClass } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  computed,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  convertFieldsToSchemaEntries,
  createEmptyModelingField,
  fieldTypeAllowsChildren,
  fieldTypeTreeLabel,
  isCombinationFieldType,
  type ModelingField,
  type ModelingFieldType,
} from '@apiora/studio-spec';

import { buildLintControlClass } from '../../utils/lint/core/project-lint-control.util';
import type { LinterSeverityFilter } from '../../utils/lint/core/project-lint-display.util';
import { ModelingFieldDetailModalService } from '../modeling-field-detail-modal/modeling-field-detail-modal.service';
import {
  ModelingReorderDirective,
  ModelingReorderHandleDirective,
  type ModelingReorder,
} from '../modeling-reorder/modeling-reorder.directive';
import { ModelingSchemaRefPickerService } from '../modeling-schema-ref-picker/modeling-schema-ref-picker.service';
import { schemaSlotTypeMenuItems } from '../modeling-type-menu/modeling-type-menu.data';
import { ModelingTypeMenuService } from '../modeling-type-menu/modeling-type-menu.service';
import type { ModelingFieldsReorder } from './modeling-fields-tree.reorder';

export type ModelingFieldNameEnterEvent = {
  fieldId: string;
  name: string;
  isLast: boolean;
  level: number;
};

@Component({
  selector: 'app-modeling-field-row',
  standalone: true,
  imports: [
    CdkDrag,
    ModelingReorderDirective,
    ModelingReorderHandleDirective,
    FormsModule,
    NgClass,
    ModelingFieldRowComponent,
  ],
  templateUrl: './modeling-field-row.component.html',
  styleUrl: './modeling-field-row.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingFieldRowComponent {
  private readonly injector = inject(Injector);
  private readonly typeMenu = inject(ModelingTypeMenuService);
  private readonly schemaRefPicker = inject(ModelingSchemaRefPickerService);
  private readonly fieldDetailModal = inject(ModelingFieldDetailModalService);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  private nameBeforeEdit = '';

  readonly field = input.required<ModelingField>();
  readonly fieldId = input.required<string>();
  readonly modelId = input<string | null>(null);
  readonly readOnly = input(false);
  readonly specVersion = input('3.0.3');
  readonly lintHighlight = input<{
    fieldId: string;
    severity: LinterSeverityFilter;
  } | null>(null);
  readonly level = input(0);
  readonly isLast = input(false);
  readonly parentCombines = input(false);
  readonly arrayItem = input(false);
  readonly selectedFieldId = input<string | null>(null);

  readonly fieldChange = output<{ fieldId: string; patch: Partial<ModelingField> }>();
  readonly selectField = output<string>();
  readonly removeField = output<string>();
  readonly addChild = output<string>();
  readonly nameEnter = output<ModelingFieldNameEnterEvent>();
  readonly fieldsReorder = output<ModelingFieldsReorder>();
  readonly reorderable = input(true);

  protected childKeys(): string[] {
    return (this.field().children ?? []).map((field) => field.id);
  }
  protected reorderChildren(event: ModelingReorder): void {
    this.fieldsReorder.emit({ ...event, parentId: this.field().id });
  }

  constructor() {
    afterNextRender(
      () => {
        if (
          this.readOnly() ||
          this.isSchemaEntry() ||
          this.arrayItem() ||
          this.field().name.trim()
        ) {
          return;
        }
        this.focusNameInput();
      },
      { injector: this.injector },
    );
  }

  protected readonly compactArray = computed(() => {
    const field = this.field();
    const item = field.children?.[0];
    return (
      field.type === 'array' &&
      field.children?.length === 1 &&
      !!item &&
      !item.unsupported &&
      !fieldTypeAllowsChildren(item.type) &&
      !item.children?.length
    );
  });

  protected canHaveChildren(): boolean {
    return (
      !this.field().unsupported &&
      fieldTypeAllowsChildren(this.field().type) &&
      !this.compactArray()
    );
  }

  protected canAddChild(): boolean {
    if (!this.canHaveChildren()) {
      return false;
    }
    if (this.field().type === 'array') {
      return !this.field().children?.length;
    }
    return true;
  }

  protected hasChildren(): boolean {
    return this.canHaveChildren() && !!this.field().children && this.field().children!.length > 0;
  }

  /** Template renderFieldsTree: full-height guide when more siblings or expanded branch. */
  protected showTreeLineFull(): boolean {
    return !this.isLast() || (this.hasChildren() && (this.field().expanded ?? false));
  }

  /** Template: half-height guide on last leaf row. */
  protected showTreeLineHalf(): boolean {
    return this.isLast() && (!this.hasChildren() || !(this.field().expanded ?? false));
  }

  /** Template: horizontal elbow for leaf property rows (no caret). */
  protected showTreeBranch(): boolean {
    return !this.canHaveChildren();
  }

  protected isSelected(): boolean {
    return (
      this.selectedFieldId() === this.fieldId() ||
      (this.compactArray() && this.selectedFieldId() === `${this.fieldId()}-child-0`)
    );
  }

  protected fieldNameDomId(): string | null {
    const modelId = this.modelId();
    if (!modelId || this.isSchemaEntry()) {
      return null;
    }

    return `modeling-field-${modelId}-${this.field().id}`;
  }

  protected lintControlClass(): string {
    const domId = this.fieldNameDomId();
    if (!domId) {
      return '';
    }

    return buildLintControlClass(domId, this.lintHighlight(), 'modeling-fields-tree');
  }

  protected isCombinaison(): boolean {
    return isCombinationFieldType(this.field().type);
  }

  /** Anonymous composition member; its type is editable but it has no property name. */
  protected isSchemaEntry(): boolean {
    return !!this.field().isSchema;
  }

  protected showReqReadOnly(): boolean {
    return (
      !this.isSchemaEntry() && !this.arrayItem() && !this.parentCombines() && !this.isCombinaison()
    );
  }

  protected typeLabel(): string {
    return fieldTypeTreeLabel(this.field());
  }

  protected typeClass(): string {
    const type = this.field().type;
    const map: Record<string, string> = {
      object: 'type-object',
      string: 'type-string',
      array: 'type-array',
      number: 'type-number',
      integer: 'type-integer',
      boolean: 'type-boolean',
      model: 'type-model',
      allOf: 'type-allof',
      oneOf: 'type-oneof',
      anyOf: 'type-anyof',
    };
    return map[type] ?? 'type-default';
  }

  protected toggleExpanded(): void {
    this.fieldChange.emit({
      fieldId: this.fieldId(),
      patch: { expanded: !this.field().expanded },
    });
  }

  protected updateName(name: string): void {
    this.fieldChange.emit({ fieldId: this.fieldId(), patch: { name } });
  }

  protected rememberNameBeforeEdit(): void {
    this.nameBeforeEdit = this.field().name;
  }

  protected onNameFocus(): void {
    this.rememberNameBeforeEdit();
    this.selectField.emit(this.fieldId());
  }

  private focusNameInput(): void {
    const input = this.nameInput()?.nativeElement;
    if (!input) {
      return;
    }
    input.focus();
    input.select();
  }

  protected handleNameKeydown(event: KeyboardEvent): void {
    if (this.readOnly() || this.isSchemaEntry()) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.updateName(this.nameBeforeEdit);
      this.nameInput()?.nativeElement.blur();
      return;
    }

    if (event.key !== 'Enter') {
      return;
    }

    event.preventDefault();

    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    this.nameEnter.emit({
      fieldId: this.fieldId(),
      name: target.value,
      isLast: this.isLast(),
      level: this.level(),
    });
  }

  protected toggleRequired(): void {
    this.fieldChange.emit({
      fieldId: this.fieldId(),
      patch: { required: !this.field().required },
    });
  }

  protected toggleReadOnly(): void {
    this.fieldChange.emit({
      fieldId: this.fieldId(),
      patch: { readOnly: !this.field().readOnly },
    });
  }

  protected openItemsDetail(event: MouseEvent): void {
    event.stopPropagation();
    const item = this.field().children?.[0];
    if (!item) return;
    const fieldId = `${this.fieldId()}-child-0`;
    this.selectField.emit(fieldId);
    this.fieldDetailModal.openField(
      item,
      (patch) => {
        this.fieldChange.emit({ fieldId, patch });
      },
      true,
    );
  }

  protected openFieldDetail(event: MouseEvent): void {
    event.stopPropagation();
    this.selectField.emit(this.fieldId());
    this.fieldDetailModal.openField(
      this.field(),
      (patch) => {
        this.fieldChange.emit({ fieldId: this.fieldId(), patch });
      },
      this.arrayItem(),
    );
  }

  protected openTypeMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.selectField.emit(this.fieldId());
    const anchor = event.currentTarget;
    if (!(anchor instanceof HTMLElement)) {
      return;
    }

    if (this.isSchemaEntry()) {
      this.openSchemaSlotTypeMenu(anchor);
      return;
    }

    this.typeMenu.open(anchor, schemaSlotTypeMenuItems(this.specVersion()), 'field', (type) => {
      const nextType = type as ModelingFieldType;
      if (nextType === 'model') {
        this.schemaRefPicker.open(this.fieldId(), this.field().schemaRef ?? '', (ref) => {
          this.fieldChange.emit({
            fieldId: this.fieldId(),
            patch: {
              type: 'model',
              schemaRef: ref,
              children: [],
            },
          });
        });
        return;
      }

      this.fieldChange.emit({
        fieldId: this.fieldId(),
        patch: {
          type: nextType,
          schemaRef: undefined,
          ...(nextType === 'array' && !this.field().children?.length
            ? {
                children: [{ ...createEmptyModelingField(), name: 'items' }],
                expanded: true,
              }
            : {}),
          ...(isCombinationFieldType(nextType) && !isCombinationFieldType(this.field().type)
            ? {
                children: convertFieldsToSchemaEntries(this.field().children ?? []),
                expanded: true,
              }
            : {}),
        },
      });
    });
  }

  private openSchemaSlotTypeMenu(anchor: HTMLElement): void {
    this.typeMenu.open(
      anchor,
      schemaSlotTypeMenuItems(this.specVersion()),
      'schema-slot',
      (type) => {
        if (type === 'model') {
          this.openSchemaRefPickerForSlot();
          return;
        }
        const nextType = type as ModelingFieldType;
        this.fieldChange.emit({
          fieldId: this.fieldId(),
          patch: {
            type: nextType,
            schemaRef: undefined,
            children: nextType === this.field().type ? this.field().children : [],
            expanded: true,
            isSchema: true,
          },
        });
      },
    );
  }

  private openSchemaRefPickerForSlot(): void {
    this.schemaRefPicker.open(this.fieldId(), this.field().schemaRef ?? '', (ref) => {
      this.fieldChange.emit({
        fieldId: this.fieldId(),
        patch: {
          type: 'model',
          schemaRef: ref,
          children: [],
          isSchema: true,
        },
      });
    });
  }
}
