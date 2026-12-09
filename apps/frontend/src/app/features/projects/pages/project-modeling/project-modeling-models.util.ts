import {
  clearModelingSchemaRefsInFields,
  buildSchemaFromModel,
  isLeafModelingModelType,
  parseModelingSchemaField,
  updateModelingRootSchema,
  convertRootFieldsForModelCombination,
  isCombinationFieldType,
  normalizeModelingField,
  renameModelingModelSchemaRefs,
  type ModelingField,
  type ModelingModel,
  type ModelingModelType,
} from '@apiora/studio-spec';

import { modelingFieldTypePatch } from '../../components/modeling-type-menu/modeling-field-type-change.util';

export function applyDeletedModel(
  models: ModelingModel[],
  id: string,
  deletedName: string,
): ModelingModel[] {
  const remaining = models.filter((model) => model.id !== id);
  if (!deletedName) {
    return remaining;
  }
  return remaining.map((model) => ({
    ...model,
    fields: clearModelingSchemaRefsInFields(model.fields, deletedName),
  }));
}

export function applyRenamedModel(
  models: ModelingModel[],
  id: string,
  oldName: string,
  newName: string,
): ModelingModel[] {
  return models.map((model) => {
    const next =
      oldName && newName && oldName !== newName
        ? renameModelingModelSchemaRefs(model, oldName, newName)
        : model;
    return model.id === id ? { ...next, name: newName } : next;
  });
}

export function applyModelShared(
  models: ModelingModel[],
  id: string,
  shared: boolean,
): ModelingModel[] {
  return models.map((model) => (model.id === id ? { ...model, shared } : model));
}

export function applyModelType(models: ModelingModel[], id: string, type: string): ModelingModel[] {
  return models.map((model) => {
    if (model.id !== id) {
      return model;
    }
    const nextType = type as ModelingModelType;
    if (model.type === nextType) return model;
    if (isLeafModelingModelType(model.type) || isLeafModelingModelType(nextType)) {
      const field = parseModelingSchemaField(buildSchemaFromModel(model));
      return (
        updateModelingRootSchema(model, { ...field, ...modelingFieldTypePatch(field, nextType) }) ??
        model
      );
    }
    const wasComb = isCombinationFieldType(model.type);
    const isComb = isCombinationFieldType(nextType);
    const fields =
      wasComb !== isComb
        ? convertRootFieldsForModelCombination(model.fields, isComb)
        : model.fields;
    return { ...model, type: nextType, fields };
  });
}

export function applyModelExemple(
  models: ModelingModel[],
  id: string,
  exemple: string,
): ModelingModel[] {
  return models.map((model) => (model.id === id ? { ...model, exemple } : model));
}

export function applyModelDescription(
  models: ModelingModel[],
  id: string,
  description: string,
): ModelingModel[] {
  return models.map((model) => {
    if (model.id !== id) {
      return model;
    }
    const extras = { ...(model.schemaExtras ?? {}) };
    if (description) {
      extras['description'] = description;
    } else {
      delete extras['description'];
    }
    const schemaExtras = Object.keys(extras).length > 0 ? extras : undefined;
    const fields = isLeafModelingModelType(model.type)
      ? model.fields.map((field) => ({ ...field, description }))
      : model.fields;
    return { ...model, schemaExtras, fields };
  });
}

export function applyModelFields(
  models: ModelingModel[],
  id: string,
  fields: ModelingField[],
): ModelingModel[] {
  return models.map((model) =>
    model.id !== id
      ? model
      : isLeafModelingModelType(model.type) && fields[0]
        ? (updateModelingRootSchema(model, fields[0]) ?? model)
        : { ...model, fields: fields.map(normalizeModelingField) },
  );
}
