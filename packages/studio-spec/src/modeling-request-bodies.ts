import { CORE_SCHEMA, load } from 'js-yaml';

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
  const doc = parseYamlDocument(content);
  if (!doc) {
    return parseModelingEndpointSchemasPayload(null);
  }
  const fromExtension =
    APIORA_MODELING_REQUEST_BODIES_KEY in doc
      ? parseModelingEndpointSchemasPayload(doc[APIORA_MODELING_REQUEST_BODIES_KEY])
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

function parseYamlDocument(content: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = load(content, { schema: CORE_SCHEMA });
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}
