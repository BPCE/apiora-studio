import {
  reconcileOrphanModelingSchemaRefsInFields,
  type ModelingEndpointSchemaDoc,
  type ModelingEndpointSchemasDoc,
  type ModelingField,
  type ModelingModel,
} from '@apiora/studio-spec';

export type ModelingSchemaTreeContext = 'model' | 'requestBody' | 'response';

export type ModelingEditorKind = 'model' | 'requestBody' | 'response' | 'parameter';

export const DEFAULT_SCHEMA_TREE_EXPANDED: Record<ModelingSchemaTreeContext, boolean> = {
  model: true,
  requestBody: true,
  response: true,
};

export function schemaTreeContextForEditorKind(
  kind: ModelingEditorKind,
): ModelingSchemaTreeContext | null {
  if (kind === 'model') {
    return 'model';
  }
  if (kind === 'requestBody') {
    return 'requestBody';
  }
  if (kind === 'response') {
    return 'response';
  }
  return null;
}

export function isSchemaTreeExpandedForEditorKind(
  kind: ModelingEditorKind,
  expandedByContext: Record<ModelingSchemaTreeContext, boolean>,
): boolean {
  const context = schemaTreeContextForEditorKind(kind);
  return context ? expandedByContext[context] : true;
}

export function findFieldInModelingTree(
  fields: ModelingField[],
  fieldId: string,
): ModelingField | null {
  for (const field of fields) {
    if (field.id === fieldId) {
      return field;
    }
    if (field.children?.length) {
      const nested = findFieldInModelingTree(field.children, fieldId);
      if (nested) {
        return nested;
      }
    }
  }
  return null;
}

export function findFieldInModels(
  models: ModelingModel[],
  fieldId: string,
): ModelingField | null {
  for (const model of models) {
    const found = findFieldInModelingTree(model.fields, fieldId);
    if (found) {
      return found;
    }
  }
  return null;
}

export function findModelingFieldForDetailModal(
  fieldId: string,
  models: ModelingModel[],
  editorKind: ModelingEditorKind,
  endpointSchema: ModelingEndpointSchemaDoc | null,
): ModelingField | null {
  const fromModels = findFieldInModels(models, fieldId);
  if (fromModels) {
    return fromModels;
  }

  if (editorKind !== 'requestBody' && editorKind !== 'response') {
    return null;
  }

  if (!endpointSchema || endpointSchema.sourceMode !== 'inline' || !endpointSchema.fields?.length) {
    return null;
  }

  return findFieldInModelingTree(endpointSchema.fields, fieldId);
}

export function reconcileEndpointDocInlineFields(
  doc: ModelingEndpointSchemasDoc,
  models: ModelingModel[],
  passthroughNames: string[],
): ModelingEndpointSchemasDoc {
  const schemas: Record<string, ModelingEndpointSchemaDoc> = {};

  for (const [key, schema] of Object.entries(doc.schemas)) {
    if (schema.sourceMode === 'inline' && schema.fields?.length) {
      schemas[key] = {
        ...schema,
        fields: reconcileOrphanModelingSchemaRefsInFields(
          schema.fields,
          models,
          passthroughNames,
        ),
      };
      continue;
    }
    schemas[key] = schema;
  }

  return { ...doc, schemas };
}
