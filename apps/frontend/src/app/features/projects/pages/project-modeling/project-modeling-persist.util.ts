import {
  buildGlobalSecurityArray,
  buildPathsFromEndpoints,
  buildSchemasFromModels,
  buildSecuritySchemesComponent,
  documentTagsFromEndpoints,
  mergeEndpointErrorSchemas,
  type EndpointOpenApiBuildContext,
  type ModelingModel,
  type OpenApiEndpointsDoc,
  type OpenApiSecurityForm,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';

import { tryParseOpenApiPreviewDocument } from '../../utils/project-spec-session.parse';

export function extractOpenApiComponentSchemas(
  components: Record<string, unknown>,
): Record<string, unknown> {
  return components['schemas'] &&
    typeof components['schemas'] === 'object' &&
    !Array.isArray(components['schemas'])
    ? (components['schemas'] as Record<string, unknown>)
    : {};
}

/** Hydrate editable Swagger schemas from native definitions, not the Swagger UI OAS3 projection. */
export function extractNativeModelingSchemas(
  content: string,
  components: Record<string, unknown>,
  version: string,
): Record<string, unknown> {
  if (version === '2.0') {
    const definitions = tryParseOpenApiPreviewDocument(content)?.['definitions'];
    if (definitions && typeof definitions === 'object' && !Array.isArray(definitions))
      return definitions as Record<string, unknown>;
    return {};
  }
  return extractOpenApiComponentSchemas(components);
}

export function buildModelingSpecExtras(input: {
  base: OpenApiSpecExtras;
  models: ModelingModel[];
  passthroughSchemas: Record<string, unknown>;
  security: OpenApiSecurityForm;
  endpoints: OpenApiEndpointsDoc | null;
  modelingBuildContext: EndpointOpenApiBuildContext;
}): OpenApiSpecExtras {
  const schemes = buildSecuritySchemesComponent(input.security.schemes);
  let components = { ...input.base.components };
  components['schemas'] = buildSchemasFromModels(input.models, input.passthroughSchemas);

  if (Object.keys(schemes).length > 0) {
    components['securitySchemes'] = schemes;
  } else {
    delete components['securitySchemes'];
  }

  const endpoints = input.endpoints?.endpoints ?? [];
  if (endpoints.length > 0) {
    components = mergeEndpointErrorSchemas(components, endpoints);
  }

  const globalSecurity = buildGlobalSecurityArray(input.security.globalRequirements);
  const tags =
    endpoints.length > 0
      ? documentTagsFromEndpoints(endpoints, input.base.tags, input.base.documentTag ?? '')
      : input.base.tags && input.base.tags.length > 0
        ? input.base.tags
        : undefined;

  const paths =
    endpoints.length > 0
      ? buildPathsFromEndpoints(endpoints, input.security, input.modelingBuildContext)
      : input.base.paths;

  return {
    paths,
    components,
    tags,
    documentTag: input.base.documentTag,
    security: globalSecurity.length > 0 ? globalSecurity : undefined,
  };
}
