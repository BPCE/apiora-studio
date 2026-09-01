import type { OpenApiDiagnostic } from '@apiora/oas-diagnostics';
import { parse } from 'yaml';

import { SPECTRAL_RUNTIME_ERROR_CODE } from './map-spectral-runtime-errors';

const HTTP_METHODS = new Set([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'head',
  'options',
  'trace',
]);

const encodePointerSegment = (segment: string): string =>
  segment.replace(/~/g, '~0').replace(/\//g, '~1');

const buildOperationIdPointer = (openApiPath: string, method: string): string =>
  `#/paths/${encodePointerSegment(openApiPath)}/${method.toLowerCase()}/operationId`;

export const suggestOperationId = (method: string, openApiPath: string): string => {
  const segments = openApiPath.replace(/^\/+/, '').split('/').filter(Boolean);
  const resourceSegment =
    [...segments].reverse().find((segment) => !/^\{.*\}$/.test(segment)) ??
    segments[0] ??
    'resource';
  const resource = resourceSegment
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();

  switch (method.toLowerCase()) {
    case 'get':
      return `${resource}_list`;
    case 'post':
      return `${resource}_create`;
    case 'put':
    case 'patch':
      return `${resource}_update`;
    case 'delete':
      return `${resource}_delete`;
    default:
      return `${resource}_${method.toLowerCase()}`;
  }
};

const buildMissingOperationIdMessage = (
  method: string,
  openApiPath: string,
): string => {
  const example = suggestOperationId(method, openApiPath);
  return `${method.toUpperCase()} ${openApiPath} is missing operationId. DigitalOcean ruleset expects snake_case like "${example}".`;
};

const isValidateOpIdNamingRuntimeDiagnostic = (
  diagnostic: OpenApiDiagnostic,
): boolean =>
  diagnostic.code === SPECTRAL_RUNTIME_ERROR_CODE &&
  diagnostic.message.toLowerCase().includes('validateopidnaming');

export const collectMissingOperationIdDiagnostics = (
  content: string,
): OpenApiDiagnostic[] | null => {
  let doc: unknown;
  try {
    doc = parse(content);
  } catch {
    return null;
  }

  if (!doc || typeof doc !== 'object' || !('paths' in doc)) {
    return null;
  }

  const paths = (doc as { paths?: unknown }).paths;
  if (!paths || typeof paths !== 'object') {
    return null;
  }

  const diagnostics: OpenApiDiagnostic[] = [];

  for (const [openApiPath, pathItem] of Object.entries(
    paths as Record<string, unknown>,
  )) {
    if (!pathItem || typeof pathItem !== 'object') {
      continue;
    }

    for (const [method, operation] of Object.entries(
      pathItem as Record<string, unknown>,
    )) {
      if (!HTTP_METHODS.has(method.toLowerCase())) {
        continue;
      }
      if (!operation || typeof operation !== 'object') {
        continue;
      }

      const operationId = (operation as { operationId?: unknown }).operationId;
      if (typeof operationId === 'string' && operationId.trim()) {
        continue;
      }

      diagnostics.push({
        severity: 'error',
        code: SPECTRAL_RUNTIME_ERROR_CODE,
        path: buildOperationIdPointer(openApiPath, method),
        message: buildMissingOperationIdMessage(method, openApiPath),
      });
    }
  }

  return diagnostics.length > 0 ? diagnostics : null;
};

export const expandMissingOperationIdDiagnostics = (
  content: string,
  runtimeDiagnostics: OpenApiDiagnostic[],
): OpenApiDiagnostic[] => {
  if (!runtimeDiagnostics.some(isValidateOpIdNamingRuntimeDiagnostic)) {
    return runtimeDiagnostics;
  }

  return collectMissingOperationIdDiagnostics(content) ?? runtimeDiagnostics;
};
