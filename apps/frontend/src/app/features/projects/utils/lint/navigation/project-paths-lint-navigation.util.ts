import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

import type { OpenApiHttpMethod, OpenApiPathRowForm } from '@apiora/studio-spec';
import { normalizeEndpointPath } from '@apiora/studio-spec';
import { parsePathsLintPointer } from '../core/project-lint-pointer.util';

export type ProjectPathsLintFieldId =
  | `paths-row-${number}-action`
  | `paths-row-${number}-method`
  | `paths-row-${number}-path`;

const includesToken = (haystack: string, token: string): boolean => haystack.includes(token);

const normalizePath = (value: string): string => normalizeEndpointPath(value);

const inferPathsRowField = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): 'action' | 'method' | 'path' => {
  const path = diagnostic.path.trim().toLowerCase();
  const haystack = `${path} ${diagnostic.code} ${diagnostic.message}`.toLowerCase();

  if (includesToken(haystack, 'method')) {
    return 'method';
  }

  if (includesToken(haystack, 'action') || includesToken(haystack, 'summary')) {
    return 'action';
  }

  return 'path';
};

export const isPathsLintDiagnostic = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): boolean => {
  const pointer = parsePathsLintPointer(diagnostic.path);
  return pointer !== null && pointer.kind !== 'operation';
};

export const resolvePathsFormFieldId = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
  rows: OpenApiPathRowForm[],
): ProjectPathsLintFieldId | null => {
  const pointer = parsePathsLintPointer(diagnostic.path);
  if (!pointer || pointer.kind === 'operation') {
    return null;
  }

  const field = inferPathsRowField(diagnostic);

  if (pointer.kind === 'paths-root') {
    return `paths-row-0-${field}`;
  }

  const rowIndex = rows.findIndex(
    (row) => normalizePath(row.path) === normalizePath(pointer.openApiPath),
  );

  if (rowIndex < 0) {
    return null;
  }

  return `paths-row-${rowIndex}-${field}`;
};

export const ensurePathsRowForLintFocus = (
  rows: OpenApiPathRowForm[],
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path'>,
): number | null => {
  const pointer = parsePathsLintPointer(diagnostic.path);
  if (!pointer || pointer.kind !== 'path') {
    return null;
  }

  const rowIndex = rows.findIndex(
    (row) => normalizePath(row.path) === normalizePath(pointer.openApiPath),
  );
  return rowIndex >= 0 ? rowIndex : null;
};

export const createEmptyPathRowForLint = (
  openApiPath: string,
  method: OpenApiHttpMethod = 'GET',
): OpenApiPathRowForm => ({
  action: '',
  method,
  path: openApiPath,
  tag: '',
});
