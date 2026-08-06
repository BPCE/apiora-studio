import { load } from "js-yaml";

import {
  parseModelingEndpointSchemasPayload,
  serializeModelingEndpointSchemasForExtension,
  type ModelingEndpointSchemasDoc,
} from "./modeling-endpoint-schemas";

export const APIORA_MODELING_REQUEST_BODIES_KEY =
  "x-apiora-modeling-request-bodies";

export type { ModelingEndpointSchemasDoc };

export {
  createEmptyModelingEndpointSchemasDoc,
  ensureModelingEndpointSchema as ensureModelingRequestBodySchema,
  getModelingEndpointSchema as getModelingRequestBodySchema,
} from "./modeling-endpoint-schemas";

export function parseModelingRequestBodiesFromOpenApiYaml(
  content: string,
): ModelingEndpointSchemasDoc {
  const doc = parseYamlDocument(content);
  if (!doc || !(APIORA_MODELING_REQUEST_BODIES_KEY in doc)) {
    return parseModelingEndpointSchemasPayload(null);
  }
  return parseModelingEndpointSchemasPayload(doc[APIORA_MODELING_REQUEST_BODIES_KEY]);
}

export function serializeModelingRequestBodiesForExtension(
  doc: ModelingEndpointSchemasDoc,
): Record<string, unknown> {
  return serializeModelingEndpointSchemasForExtension(doc);
}

function parseYamlDocument(content: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = load(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}
