import { assertSafeModelingGraph, type OpenApiDocument } from '@apiora/studio-spec';
import { CORE_SCHEMA, load as loadYaml } from 'js-yaml';

export const EMPTY_OPENAPI_YAML = `openapi: 3.0.0
info:
  title: ""
  version: ""
paths: {}
components:
  schemas: {}
`;

export function createEmptyOpenApiPreviewDocument(): OpenApiDocument {
  return {
    openapi: '3.0.0',
    info: { title: '', version: '' },
    paths: {},
    components: { schemas: {} },
  };
}

export function isBlankOpenApiYaml(yaml: string | null | undefined): boolean {
  return !String(yaml ?? '').trim();
}

export function tryParseOpenApiPreviewDocument(yaml: string): OpenApiDocument | null {
  if (isBlankOpenApiYaml(yaml)) {
    return null;
  }
  try {
    const parsed: unknown = loadYaml(yaml, { schema: CORE_SCHEMA });
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as OpenApiDocument;
  } catch {
    return null;
  }
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

export function stableJson(value: unknown): string {
  assertSafeModelingGraph(value);
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  const record = asRecord(value);
  if (!record) {
    return value;
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = sortKeysDeep(record[key]);
  }
  return sorted;
}

export function normalizeInfoText(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const HTTP_METHODS = new Set([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
]);

export function countOpenApiPathOperations(yaml: string): number {
  const doc = tryParseOpenApiPreviewDocument(yaml);
  const paths = asRecord(doc?.paths);
  if (!paths) {
    return 0;
  }
  let count = 0;
  for (const item of Object.values(paths)) {
    const pathItem = asRecord(item);
    if (!pathItem) {
      continue;
    }
    for (const [key, value] of Object.entries(pathItem)) {
      if (HTTP_METHODS.has(key.toLowerCase()) && asRecord(value)) {
        count += 1;
      }
    }
  }
  return count;
}

export function isEmptyObject(value: unknown): boolean {
  const record = asRecord(value);
  return !!record && Object.keys(record).length === 0;
}
