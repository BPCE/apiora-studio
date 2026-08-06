import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

import { type ApiEndpointForm, normalizeEndpointPath } from '@apiora/studio-spec';
import type { EndpointDetailTab } from '../../../components/endpoint-detail/endpoint-detail.component';
import { parsePathsLintPointer } from '../core/project-lint-pointer.util';

export type ProjectEndpointsLintFieldId =
  | `endpoint-${string}-path`
  | `endpoint-${string}-summary`
  | `endpoint-${string}-description`;

const includesToken = (haystack: string, token: string): boolean => haystack.includes(token);

const normalizePath = (value: string): string => normalizeEndpointPath(value);

export interface EndpointsLintFocusTarget {
  endpointId: string;
  fieldId: ProjectEndpointsLintFieldId;
  detailTab: EndpointDetailTab;
}

const inferEndpointField = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
  property?: string,
): 'path' | 'summary' | 'description' => {
  const normalizedProperty = property?.toLowerCase() ?? '';
  const haystack = `${diagnostic.path} ${diagnostic.code} ${diagnostic.message}`.toLowerCase();

  if (normalizedProperty === 'description' || includesToken(haystack, 'description')) {
    return 'description';
  }

  if (
    normalizedProperty === 'summary' ||
    normalizedProperty === 'operationid' ||
    includesToken(haystack, 'summary') ||
    includesToken(haystack, 'operationid') ||
    includesToken(diagnostic.code.toLowerCase(), 'operationid')
  ) {
    return 'summary';
  }

  return 'path';
};

export const isEndpointsLintDiagnostic = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): boolean => {
  const pointer = parsePathsLintPointer(diagnostic.path);
  return pointer?.kind === 'operation';
};

export const resolveEndpointsLintFocusTarget = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
  endpoints: ApiEndpointForm[],
): EndpointsLintFocusTarget | null => {
  const pointer = parsePathsLintPointer(diagnostic.path);
  if (!pointer || pointer.kind !== 'operation' || endpoints.length === 0) {
    return null;
  }

  const endpoint = endpoints.find(
    (item) =>
      normalizePath(item.path) === normalizePath(pointer.openApiPath) &&
      item.method === pointer.method,
  );

  if (!endpoint) {
    return null;
  }

  const field = inferEndpointField(diagnostic, pointer.property);
  const fieldId = `endpoint-${endpoint.id}-${field}` as ProjectEndpointsLintFieldId;

  return {
    endpointId: endpoint.id,
    fieldId,
    detailTab: 'infos',
  };
};
