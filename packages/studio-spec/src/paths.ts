import { load } from 'js-yaml';

import type { OpenApiNeedsForm } from './needs';

export const OPENAPI_HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

export type OpenApiHttpMethod = (typeof OPENAPI_HTTP_METHODS)[number];

/** Supported operation keys in native Path Item order, without moving metadata keys. */
export function listOpenApiPathMethods(item: Record<string, unknown>): OpenApiHttpMethod[] {
  return Object.keys(item)
    .map((key) => key.toUpperCase())
    .filter((method): method is OpenApiHttpMethod =>
      OPENAPI_HTTP_METHODS.some((supported) => supported === method),
    );
}

export interface OpenApiPathRowForm {
  action: string;
  method: OpenApiHttpMethod;
  path: string;
  tag: string;
}

export function createEmptyPathRow(): OpenApiPathRowForm {
  return { action: '', method: 'GET', path: '', tag: '' };
}

/** OpenAPI path keys must start with `/`. Empty stays empty. */
export function normalizeOpenApiPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) {
    return '';
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/** `{userId}` tokens in an OpenAPI path template, in order, without duplicates. */
export function extractPathTemplateParamNames(path: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const re = /\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(path))) {
    const name = match[1]?.trim();
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    names.push(name);
  }
  return names;
}

export function collectPathTemplateParamNamesFromPaths(paths: unknown): string[] {
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) {
    return [];
  }

  const names: string[] = [];
  const seen = new Set<string>();
  for (const path of Object.keys(paths as Record<string, unknown>)) {
    for (const name of extractPathTemplateParamNames(path)) {
      if (seen.has(name)) {
        continue;
      }
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

/**
 * Keep OpenAPI `in: path` parameters aligned with `{tokens}` in the path key.
 * Query/header params and `$ref` entries are left untouched.
 * Do not call from `buildOpenApiPathsFromRows` (stubby overlay).
 */
export function ensureOpenApiPathParametersFromTemplates(
  paths: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...paths };

  for (const [path, item] of Object.entries(paths)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }

    const names = extractPathTemplateParamNames(path);
    const nameSet = new Set(names);
    const pathItem = { ...(item as Record<string, unknown>) };
    let changed = false;

    const pathItemParameters = syncParameterList(pathItem['parameters'], nameSet, new Set(), false);
    if (pathItemParameters !== pathItem['parameters']) {
      if (pathItemParameters === undefined) {
        delete pathItem['parameters'];
      } else {
        pathItem['parameters'] = pathItemParameters;
      }
      changed = true;
    }

    const pathItemParamNames = pathParameterNames(pathItem['parameters']);

    for (const method of OPENAPI_HTTP_METHODS) {
      const key = method.toLowerCase();
      const operationRaw = pathItem[key];
      if (!operationRaw || typeof operationRaw !== 'object' || Array.isArray(operationRaw)) {
        continue;
      }

      const operation = { ...(operationRaw as Record<string, unknown>) };
      const operationParameters = syncParameterList(
        operation['parameters'],
        nameSet,
        new Set(pathItemParamNames),
        true,
      );
      if (operationParameters !== operation['parameters']) {
        if (operationParameters === undefined) {
          delete operation['parameters'];
        } else {
          operation['parameters'] = operationParameters;
        }
        pathItem[key] = operation;
        changed = true;
      }
    }

    if (changed) {
      result[path] = pathItem;
    }
  }

  return result;
}

function syncParameterList(
  raw: unknown,
  requiredPathNames: Set<string>,
  alreadyPresent: Set<string>,
  addMissing: boolean,
): unknown[] | undefined | unknown {
  const parameters = Array.isArray(raw) ? [...raw] : [];
  const kept: unknown[] = [];
  const present = new Set(alreadyPresent);

  for (const entry of parameters) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      kept.push(entry);
      continue;
    }
    const param = entry as Record<string, unknown>;
    if ('$ref' in param) {
      kept.push(entry);
      continue;
    }
    if (String(param['in'] ?? '').trim() !== 'path') {
      kept.push(entry);
      continue;
    }
    const name = String(param['name'] ?? '').trim();
    if (!name || !requiredPathNames.has(name)) {
      continue;
    }
    present.add(name);
    kept.push(entry);
  }

  if (addMissing) {
    for (const name of requiredPathNames) {
      if (present.has(name)) {
        continue;
      }
      present.add(name);
      kept.push({
        name,
        in: 'path',
        required: true,
        schema: { type: 'string' },
      });
    }
  }

  if (kept.length === 0) {
    return Array.isArray(raw) ? undefined : raw;
  }

  return kept;
}

function pathParameterNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const names: string[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue;
    }
    const param = entry as Record<string, unknown>;
    if (String(param['in'] ?? '').trim() !== 'path') {
      continue;
    }
    const name = String(param['name'] ?? '').trim();
    if (name) {
      names.push(name);
    }
  }
  return names;
}

export function extractGoalsFromNeeds(needs: OpenApiNeedsForm | null | undefined): string[] {
  if (!needs) {
    return [];
  }

  const goals: string[] = [];
  for (const block of needs.whats) {
    for (const row of block.rows) {
      const goal = row.goal.trim();
      if (goal) {
        goals.push(goal);
      }
    }
  }

  return goals;
}

export function pathRowsHaveDefinedPaths(rows: OpenApiPathRowForm[]): boolean {
  return rows.some((row) => row.path.trim().length > 0);
}

/**
 * Paths form rows from an already-parsed OpenAPI `paths` object, plus any Needs
 * goals not yet covered as an Action (empty-path rows are not persisted).
 */
export function resolvePathRowsFromOpenApiPaths(
  paths: unknown,
  needs: OpenApiNeedsForm | null | undefined,
): OpenApiPathRowForm[] {
  const parsed = parsePathsFromOpenApiPathsObject(paths);
  const goals = extractGoalsFromNeeds(needs);

  if (pathRowsHaveDefinedPaths(parsed)) {
    return mergeUnmetGoalsIntoPathRows(parsed, goals);
  }

  if (goals.length === 0) {
    return parsed;
  }

  return goals.map((goal) => ({
    action: goal,
    method: 'GET' as const,
    path: '',
    tag: '',
  }));
}

/**
 * Paths form rows from OpenAPI YAML, plus any Needs goals not yet covered
 * as an Action (empty-path rows are not persisted, so merge on every load).
 */
export function resolvePathRowsFromOpenApiYaml(
  content: string,
  needs: OpenApiNeedsForm | null | undefined,
): OpenApiPathRowForm[] {
  const doc = parseYamlDocument(content);
  return resolvePathRowsFromOpenApiPaths(doc?.['paths'], needs);
}

/** Append Needs goals that are not already represented by a Path Action. */
export function mergeUnmetGoalsIntoPathRows(
  rows: OpenApiPathRowForm[],
  goals: string[],
): OpenApiPathRowForm[] {
  if (goals.length === 0) {
    return rows;
  }

  const existingActions = new Set(
    rows.map((row) => row.action.trim()).filter((action) => action.length > 0),
  );

  const extras: OpenApiPathRowForm[] = [];
  for (const goal of goals) {
    if (existingActions.has(goal)) {
      continue;
    }
    existingActions.add(goal);
    extras.push({
      action: goal,
      method: 'GET',
      path: '',
      tag: '',
    });
  }

  return extras.length > 0 ? [...rows, ...extras] : rows;
}

/** Build path rows from a parsed OpenAPI `paths` map (no YAML re-parse). */
export function parsePathsFromOpenApiPathsObject(pathsRaw: unknown): OpenApiPathRowForm[] {
  if (!pathsRaw || typeof pathsRaw !== 'object' || Array.isArray(pathsRaw)) {
    return [createEmptyPathRow()];
  }

  const rows: OpenApiPathRowForm[] = [];
  for (const [path, pathItem] of Object.entries(pathsRaw as Record<string, unknown>)) {
    if (!pathItem || typeof pathItem !== 'object' || Array.isArray(pathItem)) {
      continue;
    }

    const item = pathItem as Record<string, unknown>;
    for (const method of listOpenApiPathMethods(item)) {
      const operation = item[method.toLowerCase()];
      if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
        continue;
      }

      const op = operation as Record<string, unknown>;
      const summary = readString(op['summary']);
      const tagsRaw = op['tags'];
      const tag = Array.isArray(tagsRaw) && tagsRaw.length > 0 ? readString(tagsRaw[0]) : '';
      rows.push({
        path: normalizeOpenApiPath(path),
        method,
        action: summary,
        tag,
      });
    }
  }

  return rows.length > 0 ? rows : [createEmptyPathRow()];
}

export function parsePathsFromOpenApiYaml(content: string): OpenApiPathRowForm[] {
  const doc = parseYamlDocument(content);
  return parsePathsFromOpenApiPathsObject(doc?.['paths']);
}

export function buildOpenApiPathsFromRows(
  rows: OpenApiPathRowForm[],
  previousPaths: Record<string, unknown> = {},
): Record<string, unknown> {
  const paths: Record<string, unknown> = {};

  for (const row of rows) {
    const path = normalizeOpenApiPath(row.path ?? '');
    const method = (row.method ?? '').trim().toLowerCase();
    if (!path || !method) {
      continue;
    }

    if (!paths[path]) {
      paths[path] = {};
    }

    const pathItem = paths[path] as Record<string, unknown>;
    const action = (row.action ?? '').trim();
    const operation: Record<string, unknown> = {
      summary: action || `${method.toUpperCase()} ${path}`,
      responses: {
        '200': { description: 'Success' },
      },
    };
    copyOperationTags(operation, previousOperation(previousPaths, path, method));
    pathItem[method] = operation;
  }

  return paths;
}

function previousOperation(
  previousPaths: Record<string, unknown>,
  path: string,
  method: string,
): Record<string, unknown> | null {
  const item = previousPaths[path];
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return null;
  }
  const operation = (item as Record<string, unknown>)[method];
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
    return null;
  }
  return operation as Record<string, unknown>;
}

function copyOperationTags(
  target: Record<string, unknown>,
  previous: Record<string, unknown> | null,
): void {
  const tags = previous?.['tags'];
  if (Array.isArray(tags) && tags.length > 0) {
    target['tags'] = tags;
  }
}

function parseYamlDocument(content: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = load(content);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readString(value: unknown): string {
  return value == null ? '' : String(value).trim();
}
