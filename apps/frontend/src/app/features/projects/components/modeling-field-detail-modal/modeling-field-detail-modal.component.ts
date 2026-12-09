import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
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

import { modelingFieldTypePatch } from '../modeling-type-menu/modeling-field-type-change.util';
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

  protected readonly fieldTypes = computed(() =>
    MODELING_FIELD_TYPES.filter(
      (type) => !this.isSwagger2() || (type !== 'oneOf' && type !== 'anyOf'),
    ),
  );
  protected readonly specVersion = computed(() => {
    const state = this.modal.state();
    return state.open && state.mode === 'field' ? state.specVersion : '3.0.3';
  });
  protected readonly isSwagger2 = computed(() => this.specVersion().startsWith('2.'));
  protected readonly showNullable = computed(
    () => this.specVersion().startsWith('3.0') && this.isScalarField(),
  );
  protected readonly showExclusiveFlags = computed(() => !this.specVersion().startsWith('3.1'));
  protected readonly arrayLimitKeys = ['minItems', 'maxItems'] as const;
  protected readonly parameterTypes = MODELING_PARAMETER_PRIMITIVE_TYPES;
  protected readonly parameterLocationOptions = MODELING_PARAMETER_LOCATION_OPTIONS;
  protected readonly behaviorOptions = MODELING_FIELD_BEHAVIOR_OPTIONS;

  protected readonly mode = computed(() => this.modal.state().mode);

  protected readonly isParameterMode = computed(() => this.mode() === 'parameter');

  protected readonly rootField = computed(() => {
    const state = this.modal.state();
    return state.open && state.mode === 'field' ? state.field : null;
  });

  protected readonly field = computed(() => {
    let field = this.rootField();
    for (let depth = 0; depth < this.modal.itemDepth(); depth++)
      field = field?.children?.[0] ?? null;
    return field;
  });
  protected readonly isArrayEditor = computed(() => this.rootField()?.type === 'array');
  protected readonly parameter = computed(() => {
    const state = this.modal.state();
    return state.open && state.mode === 'parameter' ? state.parameter : null;
  });

  protected readonly isArrayItem = computed(() => {
    const state = this.modal.state();
    return this.modal.itemDepth() > 0 || (state.open && state.mode === 'field' && state.arrayItem);
  });

  protected readonly modalTitle = computed(() =>
    this.isParameterMode()
      ? 'Parameter details'
      : this.rootField()?.type === 'array'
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

    const name = this.rootField()?.name.trim();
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

  protected close(): void {
    this.modal.close();
  }

  protected save(): void {
    this.modal.save();
  }

  protected updateFieldText(key: FieldTextKey, value: string): void {
    this.patchField({ [key]: value });
  }

  protected updateFieldBoolean(key: FieldBooleanKey, checked: boolean): void {
    this.patchField({ [key]: checked });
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
    this.patchField({ fieldExtras: extras });
  }

  protected updateUniqueItems(checked: boolean): void {
    const field = this.field();
    if (field?.type !== 'array') return;
    this.patchField({ fieldExtras: { ...field.fieldExtras, uniqueItems: checked } });
  }

  protected updateFieldRequired(checked: boolean): void {
    this.patchField({ required: checked });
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
    this.patchField(
      patchModelingFieldBehavior(value as ReturnType<typeof readModelingFieldBehavior>),
    );
  }

  protected selectArraySection(depth: number): void {
    this.modal.itemDepth.set(depth);
  }
  private patchField(patch: Partial<ModelingField>): void {
    this.modal.patchField(patch, this.modal.itemDepth());
  }

  protected updateFieldType(value: string): void {
    const field = this.field();
    if (!field) {
      return;
    }

    this.patchField(modelingFieldTypePatch(field, value as ModelingFieldType));
  }
}
