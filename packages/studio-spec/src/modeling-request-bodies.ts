import { cloneSpecValue } from './spec-record';
import { readSpecDocument } from './spec-yaml';

import { canonicalizeSpecDocument } from './spec-adapter';
import {
  hydrateModelingEndpointSchemasFromOpenApiPaths,
  parseModelingEndpointSchemasPayload,
  serializeModelingEndpointSchemasForExtension,
  type ModelingEndpointSchemasDoc,
} from './modeling-endpoint-schemas';

export const APIORA_MODELING_REQUEST_BODIES_KEY = 'x-apiora-modeling-request-bodies';

export type { ModelingEndpointSchemasDoc };

export {
  createEmptyModelingEndpointSchemasDoc,
  ensureModelingEndpointSchema as ensureModelingRequestBodySchema,
  getModelingEndpointSchema as getModelingRequestBodySchema,
} from './modeling-endpoint-schemas';

export function parseModelingRequestBodiesFromOpenApiYaml(
  content: string,
): ModelingEndpointSchemasDoc {
  return parseModelingRequestBodiesFromDocument(readSpecDocument(content, 'core'));
}

export function parseModelingRequestBodiesFromDocument(
  doc: Record<string, unknown> | null,
): ModelingEndpointSchemasDoc {
  if (!doc) {
    return parseModelingEndpointSchemasPayload(null);
  }
  const fromExtension =
    APIORA_MODELING_REQUEST_BODIES_KEY in doc
      ? parseModelingEndpointSchemasPayload(cloneSpecValue(doc[APIORA_MODELING_REQUEST_BODIES_KEY]))
      : parseModelingEndpointSchemasPayload(null);
  const canonical = canonicalizeSpecDocument(doc);
  return hydrateModelingEndpointSchemasFromOpenApiPaths(
    fromExtension,
    canonical?.document['paths'] ?? doc['paths'],
    'requestBody',
    true,
  );
}

export function serializeModelingRequestBodiesForExtension(
  doc: ModelingEndpointSchemasDoc,
): Record<string, unknown> {
  return serializeModelingEndpointSchemasForExtension(doc);
}
