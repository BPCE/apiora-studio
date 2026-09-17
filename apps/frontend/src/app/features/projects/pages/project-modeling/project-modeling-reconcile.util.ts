import {
  hydrateModelingEndpointSchemasFromOpenApiPaths,
  normalizeModelingModel,
  partitionSchemasForModeling,
  reconcileOrphanModelingSchemaRefsInFields,
  reconcileUnresolvedModelingSchemaRefs,
  type ModelingEndpointSchemasDoc,
  type ModelingModel,
} from '@apiora/studio-spec';

import { reconcileEndpointDocInlineFields } from './project-modeling-detail-modal.util';
import { ensureUniqueModelIds } from './project-modeling-display.util';

export function reconcileLoadedModelingSchemas(
  schemas: Record<string, unknown>,
  requestBodies: ModelingEndpointSchemasDoc,
  responses: ModelingEndpointSchemasDoc,
  paths: Record<string, unknown>,
): {
  models: ModelingModel[];
  requestBodies: ModelingEndpointSchemasDoc;
  responses: ModelingEndpointSchemasDoc;
  passthroughSchemas: Record<string, unknown>;
} {
  const partition = partitionSchemasForModeling(schemas);
  const passthroughNames = Object.keys(partition.passthroughSchemas);
  let models = ensureUniqueModelIds(partition.models.map(normalizeModelingModel));
  models = models.map((model) => ({
    ...model,
    fields: reconcileOrphanModelingSchemaRefsInFields(model.fields, models, passthroughNames),
  }));
  const hydratedRequestBodies = hydrateModelingEndpointSchemasFromOpenApiPaths(
    requestBodies,
    paths,
    'requestBody',
  );
  const hydratedResponses = hydrateModelingEndpointSchemasFromOpenApiPaths(
    responses,
    paths,
    'response',
  );
  return {
    models,
    requestBodies: reconcileEndpointDocInlineFields(
      reconcileUnresolvedModelingSchemaRefs(models, hydratedRequestBodies, passthroughNames),
      models,
      passthroughNames,
    ),
    responses: reconcileEndpointDocInlineFields(
      reconcileUnresolvedModelingSchemaRefs(models, hydratedResponses, passthroughNames),
      models,
      passthroughNames,
    ),
    passthroughSchemas: partition.passthroughSchemas,
  };
}
