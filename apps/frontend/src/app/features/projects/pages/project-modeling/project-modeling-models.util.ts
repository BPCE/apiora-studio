import {
  clearModelingSchemaRefsInFields,
  convertRootFieldsForModelCombination,
  isCombinationFieldType,
  normalizeModelingField,
  renameModelingSchemaRefsInFields,
  type ModelingField,
  type ModelingModel,
  type ModelingModelType,
} from '@apiora/studio-spec';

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
    if (model.id === id) {
      return { ...model, name: newName };
    }
    if (oldName && newName && oldName !== newName) {
      return {
        ...model,
        fields: renameModelingSchemaRefsInFields(model.fields, oldName, newName),
      };
    }
    return model;
  });
}

export function applyModelShared(
  models: ModelingModel[],
  id: string,
  shared: boolean,
): ModelingModel[] {
  return models.map((model) => (model.id === id ? { ...model, shared } : model));
}

export function applyModelType(
  models: ModelingModel[],
  id: string,
  type: string,
): ModelingModel[] {
  return models.map((model) => {
    if (model.id !== id) {
      return model;
    }
    const nextType = type as ModelingModelType;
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
    return { ...model, schemaExtras };
  });
}

export function applyModelFields(
  models: ModelingModel[],
  id: string,
  fields: ModelingField[],
): ModelingModel[] {
  return models.map((model) =>
    model.id === id ? { ...model, fields: fields.map(normalizeModelingField) } : model,
  );
}
