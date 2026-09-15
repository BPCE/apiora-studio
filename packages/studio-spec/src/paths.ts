import { load } from "js-yaml";

import type { OpenApiNeedsForm } from "./needs";

export const OPENAPI_HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
] as const;

export type OpenApiHttpMethod = (typeof OPENAPI_HTTP_METHODS)[number];

export interface OpenApiPathRowForm {
  action: string;
  method: OpenApiHttpMethod;
  path: string;
  tag: string;
}

export function createEmptyPathRow(): OpenApiPathRowForm {
  return { action: "", method: "GET", path: "", tag: "" };
}

export function extractGoalsFromNeeds(
  needs: OpenApiNeedsForm | null | undefined,
): string[] {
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
    method: "GET" as const,
    path: "",
    tag: "",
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
  return resolvePathRowsFromOpenApiPaths(doc?.["paths"], needs);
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
      method: "GET",
      path: "",
      tag: "",
    });
  }

  return extras.length > 0 ? [...rows, ...extras] : rows;
}

/** Build path rows from a parsed OpenAPI `paths` map (no YAML re-parse). */
export function parsePathsFromOpenApiPathsObject(
  pathsRaw: unknown,
): OpenApiPathRowForm[] {
  if (!pathsRaw || typeof pathsRaw !== "object" || Array.isArray(pathsRaw)) {
    return [createEmptyPathRow()];
  }

  const rows: OpenApiPathRowForm[] = [];
  for (const [path, pathItem] of Object.entries(
    pathsRaw as Record<string, unknown>,
  )) {
    if (!pathItem || typeof pathItem !== "object" || Array.isArray(pathItem)) {
      continue;
    }

    const item = pathItem as Record<string, unknown>;
    for (const method of OPENAPI_HTTP_METHODS) {
      const operation = item[method.toLowerCase()];
      if (
        !operation ||
        typeof operation !== "object" ||
        Array.isArray(operation)
      ) {
        continue;
      }

      const op = operation as Record<string, unknown>;
      const summary = readString(op["summary"]);
      const tagsRaw = op["tags"];
      const tag =
        Array.isArray(tagsRaw) && tagsRaw.length > 0
          ? readString(tagsRaw[0])
          : "";
      rows.push({
        path,
        method,
        action: summary,
        tag,
      });
    }
  }

  return rows.length > 0 ? rows : [createEmptyPathRow()];
}

export function parsePathsFromOpenApiYaml(
  content: string,
): OpenApiPathRowForm[] {
  const doc = parseYamlDocument(content);
  return parsePathsFromOpenApiPathsObject(doc?.["paths"]);
}

export function buildOpenApiPathsFromRows(
  rows: OpenApiPathRowForm[],
  previousPaths: Record<string, unknown> = {},
): Record<string, unknown> {
  const paths: Record<string, unknown> = {};

  for (const row of rows) {
    const path = (row.path ?? "").trim();
    const method = (row.method ?? "").trim().toLowerCase();
    if (!path || !method) {
      continue;
    }

    if (!paths[path]) {
      paths[path] = {};
    }

    const pathItem = paths[path] as Record<string, unknown>;
    const action = (row.action ?? "").trim();
    const operation: Record<string, unknown> = {
      summary: action || `${method.toUpperCase()} ${path}`,
      responses: {
        "200": { description: "Success" },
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
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return null;
  }
  const operation = (item as Record<string, unknown>)[method];
  if (!operation || typeof operation !== "object" || Array.isArray(operation)) {
    return null;
  }
  return operation as Record<string, unknown>;
}

function copyOperationTags(
  target: Record<string, unknown>,
  previous: Record<string, unknown> | null,
): void {
  const tags = previous?.["tags"];
  if (Array.isArray(tags) && tags.length > 0) {
    target["tags"] = tags;
  }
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

function readString(value: unknown): string {
  return value == null ? "" : String(value).trim();
}
