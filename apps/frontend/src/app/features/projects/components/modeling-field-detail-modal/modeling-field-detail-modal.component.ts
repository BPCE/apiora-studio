import { ChangeDetectionStrategy, Component, computed, HostListener, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  SwitchComponent,
  TextareaComponent,
} from '@apiora/angular-ui';
import {
  convertFieldsToSchemaEntries,
  isCombinationFieldType,
  isNumericModelingFieldType,
  isScalarModelingFieldType,
  MODELING_FIELD_BEHAVIOR_OPTIONS,
  MODELING_FIELD_FORMAT_OPTIONS,
  MODELING_FIELD_TYPES,
  MODELING_PARAMETER_LOCATION_OPTIONS,
  MODELING_PARAMETER_PRIMITIVE_TYPES,
  patchModelingFieldBehavior,
  readModelingFieldBehavior,
  type ModelingField,
  type ModelingFieldType,
  type ModelingParameterLocation,
  type ModelingParameterPrimitiveType,
  type ModelingScalarFieldType,
} from '@apiora/studio-spec';

import { ModelingFieldDetailModalService } from './modeling-field-detail-modal.service';

type FieldTextKey = keyof Pick<
  ModelingField,
  | 'description'
  | 'format'
  | 'example'
  | 'schemaRef'
  | 'fieldDefault'
  | 'enumText'
  | 'minimum'
  | 'maximum'
  | 'multipleOf'
  | 'minLength'
  | 'maxLength'
  | 'pattern'
>;

type FieldBooleanKey = keyof Pick<
  ModelingField,
  'required' | 'nullable' | 'deprecated' | 'exclusiveMinimum' | 'exclusiveMaximum'
>;

@Component({
  selector: 'app-modeling-field-detail-modal',
  standalone: true,
  imports: [
    FormsModule,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    ButtonComponent,
    SwitchComponent,
    TextareaComponent,
  ],
  templateUrl: './modeling-field-detail-modal.component.html',
  styleUrl: './modeling-field-detail-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelingFieldDetailModalComponent {
  protected readonly modal = inject(ModelingFieldDetailModalService);

  protected readonly fieldTypes = MODELING_FIELD_TYPES;
  protected readonly arrayLimitKeys = ['minItems', 'maxItems'] as const;
  protected readonly parameterTypes = MODELING_PARAMETER_PRIMITIVE_TYPES;
  protected readonly parameterLocationOptions = MODELING_PARAMETER_LOCATION_OPTIONS;
  protected readonly behaviorOptions = MODELING_FIELD_BEHAVIOR_OPTIONS;

  protected readonly mode = computed(() => this.modal.state().mode);

  protected readonly isParameterMode = computed(() => this.mode() === 'parameter');

  protected readonly field = computed(() => {
    const state = this.modal.state();
    return state.open && state.mode === 'field' ? state.field : null;
  });

  protected readonly parameter = computed(() => {
    const state = this.modal.state();
    return state.open && state.mode === 'parameter' ? state.parameter : null;
  });

  protected readonly isArrayItem = computed(() => {
    const state = this.modal.state();
    return state.open && state.mode === 'field' && state.arrayItem;
  });

  protected readonly modalTitle = computed(() =>
    this.isParameterMode()
      ? 'Parameter details'
      : this.isArrayItem()
        ? 'Array items details'
        : this.field()?.type === 'array'
          ? 'Array details'
          : 'Field details',
  );

  protected readonly entityLabel = computed(() =>
    this.isParameterMode() ? 'Parameter:' : this.isArrayItem() ? 'Items:' : 'Field:',
  );

  protected readonly entityNameLabel = computed(() => {
    if (this.isParameterMode()) {
      const name = this.parameter()?.name.trim();
      return name || '(empty)';
    }

    const name = this.field()?.name.trim();
    return name || '(empty)';
  });

  protected readonly showSchemaRef = computed(() => this.field()?.type === 'model');

  protected readonly showRequired = computed(() => {
    if (this.isParameterMode()) {
      return true;
    }

    const field = this.field();
    if (!field) {
      return false;
    }

    return !this.isArrayItem() && !field.isSchema && !isCombinationFieldType(field.type);
  });

  protected readonly isScalarField = computed(() => {
    const field = this.field();
    return field ? isScalarModelingFieldType(field.type) : false;
  });

  protected readonly isNumericField = computed(() => {
    const field = this.field();
    return field ? isNumericModelingFieldType(field.type) : false;
  });

  protected readonly isStringField = computed(() => this.field()?.type === 'string');

  protected readonly isBooleanField = computed(() => this.field()?.type === 'boolean');

  protected readonly formatOptions = computed(() => {
    const field = this.field();
    if (!field || !isScalarModelingFieldType(field.type)) {
      return [];
    }

    return MODELING_FIELD_FORMAT_OPTIONS[field.type as ModelingScalarFieldType];
  });

  protected readonly fieldBehavior = computed(() => {
    const field = this.field();
    return field ? readModelingFieldBehavior(field) : 'readWrite';
  });

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.modal.state().open) {
      this.modal.close();
    }
  }

  protected close(): void {
    this.modal.close();
  }

  protected save(): void {
    this.modal.save();
  }

  protected updateFieldText(key: FieldTextKey, value: string): void {
    this.modal.patchField({ [key]: value });
  }

  protected updateFieldBoolean(key: FieldBooleanKey, checked: boolean): void {
    this.modal.patchField({ [key]: checked });
  }

  protected updateArrayLimit(key: 'minItems' | 'maxItems', value: string): void {
    const field = this.field();
    if (field?.type !== 'array') return;
    const extras = { ...field.fieldExtras };
    if (!value.trim()) delete extras[key];
    else {
      const limit = Number(value);
      if (!Number.isSafeInteger(limit) || limit < 0) return;
      extras[key] = limit;
    }
    this.modal.patchField({ fieldExtras: extras });
  }

  protected updateUniqueItems(checked: boolean): void {
    const field = this.field();
    if (field?.type !== 'array') return;
    this.modal.patchField({ fieldExtras: { ...field.fieldExtras, uniqueItems: checked } });
  }

  protected updateFieldRequired(checked: boolean): void {
    this.modal.patchField({ required: checked });
  }

  protected updateParameterRequired(checked: boolean): void {
    if (this.parameter()?.required === checked) {
      return;
    }
    this.modal.patchParameter({ required: checked });
  }

  protected updateParameterText(key: 'description' | 'format' | 'example', value: string): void {
    const current = this.parameter();
    if (!current || current[key] === value) {
      return;
    }
    this.modal.patchParameter({ [key]: value });
  }

  protected updateParameterLocation(location: ModelingParameterLocation): void {
    if (this.parameter()?.in === location) {
      return;
    }
    this.modal.patchParameter({ in: location });
  }

  protected updateParameterType(type: ModelingParameterPrimitiveType): void {
    const current = this.parameter();
    if (!current || current.type === type) {
      return;
    }

    const patch: Partial<typeof current> = { type };
    if (current.format.trim()) {
      patch.format = '';
    }
    this.modal.patchParameter(patch);
  }

  protected updateBehavior(value: string): void {
    this.modal.patchField(
      patchModelingFieldBehavior(value as ReturnType<typeof readModelingFieldBehavior>),
    );
  }

  protected updateFieldType(value: string): void {
    const field = this.field();
    if (!field) {
      return;
    }

    const nextType = value as ModelingFieldType;
    if (nextType === 'model') {
      this.modal.patchField({
        type: 'model',
        schemaRef: field.schemaRef ?? '',
        children: [],
      });
      return;
    }

    const patch: Partial<ModelingField> = {
      type: nextType,
      schemaRef: undefined,
    };

    if (isCombinationFieldType(nextType) && !isCombinationFieldType(field.type)) {
      patch.children = convertFieldsToSchemaEntries(field.children ?? []);
      patch.expanded = true;
    }

    this.modal.patchField(patch);
  }
}
