import { cloneSpecValue } from './spec-record';
import { readSpecDocument } from './spec-yaml';

import { canonicalizeSpecDocument } from './spec-adapter';
import {
  hydrateModelingEndpointSchemasFromOpenApiPaths,
  parseModelingEndpointSchemasPayload,
  serializeModelingEndpointSchemasForExtension,
  type ModelingEndpointSchemasDoc,
} from './modeling-endpoint-schemas';

export const APIORA_MODELING_RESPONSES_KEY = 'x-apiora-modeling-responses';

export type { ModelingEndpointSchemasDoc };

export {
  createEmptyModelingEndpointSchemasDoc,
  ensureModelingEndpointSchema as ensureModelingResponseSchema,
  getModelingEndpointSchema as getModelingResponseSchema,
} from './modeling-endpoint-schemas';

export function parseModelingResponsesFromOpenApiYaml(content: string): ModelingEndpointSchemasDoc {
  return parseModelingResponsesFromDocument(readSpecDocument(content, 'core'));
}

export function parseModelingResponsesFromDocument(
  doc: Record<string, unknown> | null,
): ModelingEndpointSchemasDoc {
  if (!doc) {
    return parseModelingEndpointSchemasPayload(null);
  }
  const fromExtension =
    APIORA_MODELING_RESPONSES_KEY in doc
      ? parseModelingEndpointSchemasPayload(cloneSpecValue(doc[APIORA_MODELING_RESPONSES_KEY]))
      : parseModelingEndpointSchemasPayload(null);
  const canonical = canonicalizeSpecDocument(doc);
  return hydrateModelingEndpointSchemasFromOpenApiPaths(
    fromExtension,
    canonical?.document['paths'] ?? doc['paths'],
    'response',
    true,
  );
}

export function serializeModelingResponsesForExtension(
  doc: ModelingEndpointSchemasDoc,
): Record<string, unknown> {
  return serializeModelingEndpointSchemasForExtension(doc);
}
