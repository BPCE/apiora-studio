import {
  applySecurityToPaths,
  buildGlobalSecurityArray,
  buildSecuritySchemesComponent,
  mergePathsWithSecurity,
  type OpenApiPathRowForm,
  type OpenApiSecurityForm,
  type OpenApiSpecExtras,
  type SecuritySchemeForm,
} from '@apiora/studio-spec';

import type { SecurityRouteRow } from './project-security-form.util';

export function withSecuritySchemeComponents(
  components: OpenApiSpecExtras['components'],
  schemes: SecuritySchemeForm[],
): OpenApiSpecExtras['components'] {
  const securitySchemes = buildSecuritySchemesComponent(schemes);
  const next = { ...components };

  if (Object.keys(securitySchemes).length > 0) {
    next['securitySchemes'] = securitySchemes;
  } else {
    delete next['securitySchemes'];
  }

  return next;
}

export function buildSecuritySpecExtras(
  base: OpenApiSpecExtras,
  securityState: OpenApiSecurityForm,
  routeRows: SecurityRouteRow[],
): OpenApiSpecExtras {
  const components = withSecuritySchemeComponents(base.components, securityState.schemes);
  const globalSecurity = buildGlobalSecurityArray(securityState.globalRequirements);

  // Never rebuild paths from empty-action route rows (that replaces summaries with
  // "POST /pet" and wipes locked richness). Overlay security onto existing paths.
  const paths =
    Object.keys(base.paths).length > 0
      ? applySecurityToPaths(base.paths, securityState.endpointOverrides, 'replace')
      : routeRows.length > 0
        ? mergePathsWithSecurity(
            routeRows.map((row) => ({
              path: row.path,
              method: row.method as OpenApiPathRowForm['method'],
              action: '',
              tag: '',
            })),
            securityState.endpointOverrides,
          )
        : {};

  return {
    paths,
    components,
    tags: base.tags,
    documentTag: base.documentTag,
    security: globalSecurity.length > 0 ? globalSecurity : undefined,
  };
}
