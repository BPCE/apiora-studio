import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

import { type ModelingField, type ModelingModel } from '@apiora/studio-spec';
import { parseSchemaLintPointer } from '../core/project-lint-pointer.util';

export type ProjectModelingLintFieldId =
  | `modeling-model-name-${string}`
  | `modeling-field-${string}-${string}`;

export interface ModelingLintFocusTarget {
  modelId: string;
  fieldId: ProjectModelingLintFieldId;
  modelingFieldTreeId: string | null;
}

const findFieldByName = (fields: ModelingField[], propertyName: string): ModelingField | null => {
  for (const field of fields) {
    if (field.name === propertyName) {
      return field;
    }

    if (field.children?.length) {
      const nested = findFieldByName(field.children, propertyName);
      if (nested) {
        return nested;
      }
    }
  }

  return null;
};

const findModelForSchema = (models: ModelingModel[], schemaName: string): ModelingModel | null => {
  const exact = models.find((model) => model.name === schemaName);
  if (exact) {
    return exact;
  }

  const insensitive = models.find((model) => model.name.toLowerCase() === schemaName.toLowerCase());
  return insensitive ?? null;
};

export const isModelingLintDiagnostic = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): boolean => {
  const path = diagnostic.path.trim().toLowerCase();
  const code = diagnostic.code.trim().toLowerCase();

  return path.includes('/components/schemas') || code.startsWith('model-integrity');
};

export const resolveModelingLintFocusTarget = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
  models: ModelingModel[],
): ModelingLintFocusTarget | null => {
  if (models.length === 0) {
    return null;
  }

  const schemaPointer = parseSchemaLintPointer(diagnostic.path);
  const model = schemaPointer
    ? findModelForSchema(models, schemaPointer.schemaName)
    : (models[0] ?? null);

  if (!model) {
    return null;
  }

  const propertyName = schemaPointer?.propertyPath.at(-1);
  if (propertyName) {
    const field = findFieldByName(model.fields, propertyName);
    if (field) {
      return {
        modelId: model.id,
        fieldId: `modeling-field-${model.id}-${field.id}`,
        modelingFieldTreeId: findModelingFieldTreeId(model.fields, field.id),
      };
    }
  }

  return {
    modelId: model.id,
    fieldId: `modeling-model-name-${model.id}`,
    modelingFieldTreeId: null,
  };
};

export const findModelingFieldTreeId = (
  fields: ModelingField[],
  fieldId: string,
  parentPath = '',
): string | null => {
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const treeId = parentPath ? `${parentPath}-child-${index}` : `${index}`;

    if (field.id === fieldId) {
      return treeId;
    }

    if (field.children?.length) {
      const nested = findModelingFieldTreeId(field.children, fieldId, treeId);
      if (nested) {
        return nested;
      }
    }
  }

  return null;
};
