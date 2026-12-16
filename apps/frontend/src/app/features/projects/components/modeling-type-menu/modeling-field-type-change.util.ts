import {
  convertFieldsToSchemaEntries,
  createEmptyModelingField,
  isCombinationFieldType,
  isNumericModelingFieldType,
  type ModelingField,
  type ModelingFieldType,
} from '@apiora/studio-spec';

/** A type change is shared by the inline selector and the existing configuration draft. */
export function modelingFieldTypePatch(
  field: ModelingField,
  nextType: ModelingFieldType,
): Partial<ModelingField> {
  if (nextType === field.type) return {};
  const patch: Partial<ModelingField> = {
    type: nextType,
    schemaRef: nextType === 'model' ? (field.schemaRef ?? '') : undefined,
    children: nextType === 'array' ? [{ ...createEmptyModelingField(), name: 'items' }] : [],
    format: '',
    ...(nextType !== 'string' ? { minLength: '', maxLength: '', pattern: '' } : {}),
    ...(!isNumericModelingFieldType(nextType)
      ? {
          minimum: '',
          maximum: '',
          multipleOf: '',
          exclusiveMinimum: false,
          exclusiveMaximum: false,
        }
      : {}),
  };
  if (isCombinationFieldType(nextType) && !isCombinationFieldType(field.type)) {
    patch.children = convertFieldsToSchemaEntries(field.children ?? []);
    patch.expanded = true;
  }
  return patch;
}
