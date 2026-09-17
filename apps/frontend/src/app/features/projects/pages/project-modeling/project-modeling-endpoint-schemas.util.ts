import {
  convertRootFieldsForModelCombination,
  createEmptyModelingEndpointSchemaDoc,
  ensureModelingRequestBodySchema,
  ensureModelingResponseSchema,
  hydrateModelingEndpointSchemasFromOpenApiPaths,
  isCombinationFieldType,
  normalizeModelingField,
  type ModelingEndpointSchemaDoc,
  type ModelingEndpointSchemasDoc,
  type ModelingField,
  type ModelingModelType,
} from '@apiora/studio-spec';

import type { ModelingEditorKind } from './project-modeling-detail-modal.util';

export function selectedEndpointSchemaKey(
  kind: ModelingEditorKind,
  requestBodyKey: string | null,
  responseKey: string | null,
): string | null {
  if (kind === 'requestBody') {
    return requestBodyKey;
  }
  if (kind === 'response') {
    return responseKey;
  }
  return null;
}

export function patchEndpointSchemaDoc(
  doc: ModelingEndpointSchemasDoc,
  key: string,
  patch: Partial<ModelingEndpointSchemaDoc>,
): ModelingEndpointSchemasDoc {
  const current = doc.schemas[key] ?? createEmptyModelingEndpointSchemaDoc();
  return {
    ...doc,
    schemas: {
      ...doc.schemas,
      [key]: { ...current, ...patch },
    },
  };
}

export function hydrateAndEnsureRequestBodySchema(
  doc: ModelingEndpointSchemasDoc,
  paths: Record<string, unknown>,
  key: string,
): ModelingEndpointSchemasDoc {
  const hydrated = hydrateModelingEndpointSchemasFromOpenApiPaths(doc, paths, 'requestBody');
  ensureModelingRequestBodySchema(hydrated, key);
  return { ...hydrated, schemas: { ...hydrated.schemas } };
}

export function hydrateAndEnsureResponseSchema(
  doc: ModelingEndpointSchemasDoc,
  paths: Record<string, unknown>,
  key: string,
): ModelingEndpointSchemasDoc {
  const hydrated = hydrateModelingEndpointSchemasFromOpenApiPaths(doc, paths, 'response');
  ensureModelingResponseSchema(hydrated, key);
  return { ...hydrated, schemas: { ...hydrated.schemas } };
}

export function endpointSchemaPatchForMenuType(
  type: string,
  currentFields: ModelingField[],
): Partial<ModelingEndpointSchemaDoc> | 'open-ref-picker' {
  if (type === 'model') {
    return 'open-ref-picker';
  }

  const modelType = type as ModelingModelType;
  const isCombination = isCombinationFieldType(modelType);
  const fields = convertRootFieldsForModelCombination(currentFields, isCombination);
  return {
    sourceMode: 'inline',
    schemaRef: '',
    type: modelType,
    fields,
  };
}

export function normalizeEndpointSchemaFields(fields: ModelingField[]): ModelingField[] {
  return fields.map(normalizeModelingField);
}
