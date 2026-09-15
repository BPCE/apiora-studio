import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

import { type ApiEndpointForm, normalizeEndpointPath } from '@apiora/studio-spec';
import type { EndpointDetailTab } from '../../../components/endpoint-detail/endpoint-detail.component';
import { parsePathsLintPointer } from '../core/project-lint-pointer.util';

export type ProjectEndpointsLintFieldId =
  | `endpoint-${string}-path`
  | `endpoint-${string}-summary`
  | `endpoint-${string}-description`
  | `endpoint-${string}-operationId`
  | `endpoint-${string}-tag`;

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
): 'path' | 'summary' | 'description' | 'operationId' | 'tag' => {
  const normalizedProperty = property?.toLowerCase() ?? '';
  const haystack = `${diagnostic.path} ${diagnostic.code} ${diagnostic.message}`.toLowerCase();

  if (normalizedProperty === 'description' || includesToken(haystack, 'description')) {
    return 'description';
  }

  if (
    normalizedProperty === 'operationid' ||
    includesToken(haystack, 'operationid') ||
    includesToken(haystack, 'validateopidnaming')
  ) {
    return 'operationId';
  }

  if (
    normalizedProperty === 'tags' ||
    normalizedProperty === 'tag' ||
    includesToken(haystack, '/tags') ||
    includesToken(haystack, 'operation-tags')
  ) {
    return 'tag';
  }

  if (normalizedProperty === 'summary' || includesToken(haystack, 'summary')) {
    return 'summary';
  }

  return 'path';
};

export const isOperationIdLintDiagnostic = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): boolean => {
  const haystack = `${diagnostic.path} ${diagnostic.code} ${diagnostic.message}`.toLowerCase();
  return (
    includesToken(haystack, 'operationid') ||
    includesToken(haystack, 'validateopidnaming')
  );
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
  if (endpoints.length === 0) {
    return null;
  }

  const pointer = parsePathsLintPointer(diagnostic.path);
  if (pointer?.kind === 'operation') {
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
  }

  if (isOperationIdLintDiagnostic(diagnostic)) {
    const endpoint =
      endpoints.find((item) => !item.operationId.trim()) ?? endpoints[0];
    const fieldId = `endpoint-${endpoint.id}-operationId` as ProjectEndpointsLintFieldId;

    return {
      endpointId: endpoint.id,
      fieldId,
      detailTab: 'infos',
    };
  }

  return null;
};
