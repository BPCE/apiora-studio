import { load } from "js-yaml";

import { canonicalizeSpecDocument } from "./spec-adapter";
import {
  buildOpenApiSchemaFromModelingEndpointDoc,
  defaultResponseCodeForMethod,
  endpointKeyFromParts,
  methodUsesRequestBody,
  type ModelingEndpointSchemaDoc,
} from "./modeling-endpoint-schema";
import type { ModelingEndpointSchemasDoc } from "./modeling-request-bodies";
import type { OpenApiInfoForm } from "./info";
import {
  OPENAPI_HTTP_METHODS,
  extractPathTemplateParamNames,
  type OpenApiHttpMethod,
  type OpenApiPathRowForm,
} from "./paths";
import { applySecurityToPaths, type OpenApiSecurityForm } from "./security";

export const APIORA_ENDPOINTS_EXTENSION_KEY = "x-apiora-endpoints";
export const APIORA_ENDPOINTS_VERSION = 1;

export type EndpointParamKind = "headers" | "path" | "query";
export type EndpointParamType = "string" | "number" | "integer" | "boolean";
export type EndpointErrorStyle = "rfc7807" | "custom";
export type EndpointResponseType = "success" | "error";

export interface EndpointParamRow {
  name: string;
  type: EndpointParamType;
  required: boolean;
  description: string;
  modelingParameterId?: string;
}

export interface EndpointIoInputRow {
  contentType: string;
  modelRef: string;
}

export interface EndpointIoOutputRow {
  httpCode: string;
  responseType: EndpointResponseType;
  modelRef: string;
}

export interface EndpointErrorHttpRow {
  code: string;
  meaning: string;
}

export interface EndpointErrorMappingRow {
  businessCode: string;
  http: string;
  message: string;
}

export interface EndpointErrorsForm {
  style: EndpointErrorStyle;
  schemaRef: string;
  contentType: string;
  http: EndpointErrorHttpRow[];
  mapping: EndpointErrorMappingRow[];
}

export interface ApiEndpointForm {
  id: string;
  method: OpenApiHttpMethod;
  path: string;
  deprecated: boolean;
  action: string;
  description: string;
  operationId: string;
  tag: string;
  params: Record<EndpointParamKind, EndpointParamRow[]>;
  io: {
    inputs: EndpointIoInputRow[];
    outputs: EndpointIoOutputRow[];
  };
  errors: EndpointErrorsForm;
}

export interface EndpointOpenApiBuildContext {
  requestBodySchemas?: ModelingEndpointSchemasDoc | null;
  responseSchemas?: ModelingEndpointSchemasDoc | null;
}

export interface OpenApiEndpointsDoc {
  apioraEndpointsVersion: number;
  endpoints: ApiEndpointForm[];
}

let endpointIdCounter = 0;

export function nextEndpointId(): string {
  endpointIdCounter += 1;
  return `ep-${endpointIdCounter}`;
}

export function resetEndpointIdCounter(maxFromExisting = 0): void {
  endpointIdCounter = Math.max(endpointIdCounter, maxFromExisting);
}

export function methodBadgeClass(method: string): string {
  const m = method.toUpperCase();
  if (m === "GET") {
    return "endpoints-method--get";
  }
  if (m === "POST") {
    return "endpoints-method--post";
  }
  if (m === "PUT") {
    return "endpoints-method--put";
  }
  if (m === "PATCH") {
    return "endpoints-method--patch";
  }
  if (m === "DELETE") {
    return "endpoints-method--delete";
  }
  return "endpoints-method--default";
}

export function createDefaultEndpointErrors(): EndpointErrorsForm {
  return {
    style: "rfc7807",
    schemaRef: "",
    contentType: "application/problem+json",
    http: [],
    mapping: [],
  };
}

export function createEmptyEndpoint(goal = ""): ApiEndpointForm {
  return {
    id: nextEndpointId(),
    method: "GET",
    deprecated: false,
    action: goal,
    description: "",
    operationId: "",
    tag: "",
    path: "",
    params: {
      headers: [],
      path: [],
      query: [],
    },
    io: {
      inputs: [],
      outputs: [],
    },
    errors: createDefaultEndpointErrors(),
  };
}

/** Default REST CRUD set (same as the HTML template seed). */
export function createCrudSeedEndpoints(): ApiEndpointForm[] {
  const seed: Array<{
    method: OpenApiHttpMethod;
    action: string;
    path: string;
  }> = [
    { method: "GET", action: "List users", path: "/users" },
    { method: "GET", action: "Get user by id", path: "/users/{userId}" },
    { method: "POST", action: "Create user", path: "/users" },
    { method: "PUT", action: "Replace user", path: "/users/{userId}" },
    { method: "PATCH", action: "Update user", path: "/users/{userId}" },
    { method: "DELETE", action: "Delete user", path: "/users/{userId}" },
  ];

  return seed.map((item) => {
    const endpoint = createEmptyEndpoint(item.action);
    endpoint.method = item.method;
    endpoint.path = item.path;
    syncEndpointPathParamsFromTemplate(endpoint);
    return endpoint;
  });
}

export function createEmptyEndpointsDoc(): OpenApiEndpointsDoc {
  return {
    apioraEndpointsVersion: APIORA_ENDPOINTS_VERSION,
    endpoints: [],
  };
}

export function parseEndpointsFromOpenApiYaml(
  content: string,
): OpenApiEndpointsDoc {
  const doc = parseYamlDocument(content);
  if (!doc) {
    return createEmptyEndpointsDoc();
  }

  if (APIORA_ENDPOINTS_EXTENSION_KEY in doc) {
    const fromExtension = parseEndpointsPayload(
      doc[APIORA_ENDPOINTS_EXTENSION_KEY],
    );
    applyOperationTagsFromOpenApiPaths(fromExtension.endpoints, doc["paths"]);
    syncEndpointIdCounterFromList(fromExtension.endpoints);
    return fromExtension;
  }

  const fromPaths = endpointsFromOpenApiPaths(
    canonicalizeSpecDocument(doc)?.document["paths"] ?? doc["paths"],
  );
  if (fromPaths.length > 0) {
    syncEndpointIdCounterFromList(fromPaths);
    return {
      apioraEndpointsVersion: APIORA_ENDPOINTS_VERSION,
      endpoints: fromPaths,
    };
  }

  // Needs goals seed Paths actions only; Endpoints come from Paths / OpenAPI paths.
  return createEmptyEndpointsDoc();
}

export function endpointsFromPathRows(
  rows: OpenApiPathRowForm[],
): ApiEndpointForm[] {
  return rows
    .filter((row) => (row.path ?? "").trim())
    .map((row) => {
      const endpoint = createEmptyEndpoint((row.action ?? "").trim());
      endpoint.method = row.method;
      endpoint.path = (row.path ?? "").trim();
      endpoint.tag = (row.tag ?? "").trim();
      syncEndpointPathParamsFromTemplate(endpoint);
      return endpoint;
    });
}

/** Align `params.path` with `{tokens}` in the path. Template is the source of truth. */
export function syncEndpointPathParamsFromTemplate(
  endpoint: ApiEndpointForm,
): void {
  const names = extractPathTemplateParamNames(endpoint.path);
  const byName = new Map(
    endpoint.params.path
      .filter((row) => row.name.trim())
      .map((row) => [row.name.trim(), row] as const),
  );
  endpoint.params.path = names.map((name) => {
    const existing = byName.get(name);
    if (existing) {
      return { ...existing, name, required: true };
    }
    return {
      name,
      type: "string",
      required: true,
      description: "",
    };
  });
}

/**
 * OpenAPI `paths` is the contract for which operations exist. Keep endpoint
 * forms (ids, headers, I/O) when the method + path still match, or when the
 * path only changed by `{param}` tokens.
 */
export function reconcileEndpointsWithPathRows(
  existing: ApiEndpointForm[],
  rows: OpenApiPathRowForm[],
): ApiEndpointForm[] {
  const concrete = rows.filter((row) => (row.path ?? "").trim());
  if (concrete.length === 0) {
    return [];
  }

  const used = new Set<string>();
  const result: ApiEndpointForm[] = [];

  for (const row of concrete) {
    const path = (row.path ?? "").trim();
    const action = (row.action ?? "").trim();
    const match = findMatchingEndpoint(existing, used, row.method, path, action);
    const endpoint = match
      ? {
          ...match,
          params: { ...match.params },
        }
      : createEmptyEndpoint(action);
    if (match) {
      used.add(match.id);
    }
    endpoint.method = row.method;
    endpoint.path = path;
    if (action) {
      endpoint.action = action;
    }
    const tag = (row.tag ?? "").trim();
    if (tag) {
      endpoint.tag = tag;
    }
    syncEndpointPathParamsFromTemplate(endpoint);
    result.push(endpoint);
  }

  return result;
}

function findMatchingEndpoint(
  existing: ApiEndpointForm[],
  used: Set<string>,
  method: OpenApiHttpMethod,
  path: string,
  action: string,
): ApiEndpointForm | undefined {
  const unused = existing.filter((endpoint) => !used.has(endpoint.id));
  const normalized = normalizeEndpointPath(path);
  const exact = unused.find(
    (endpoint) =>
      endpoint.method === method &&
      normalizeEndpointPath(endpoint.path) === normalized,
  );
  if (exact) {
    return exact;
  }

  const staticKey = pathStaticKey(path);
  const staticMatches = unused.filter(
    (endpoint) =>
      endpoint.method === method && pathStaticKey(endpoint.path) === staticKey,
  );
  if (staticMatches.length === 1) {
    return staticMatches[0];
  }

  if (!action) {
    return undefined;
  }
  const actionMatches = unused.filter(
    (endpoint) =>
      endpoint.method === method && endpoint.action.trim() === action,
  );
  return actionMatches.length === 1 ? actionMatches[0] : undefined;
}

function pathStaticKey(path: string): string {
  const parts = normalizeEndpointPath(path)
    .split("/")
    .filter(Boolean)
    .filter((segment) => !/^\{[^{}]+\}$/.test(segment));
  return `/${parts.join("/")}`;
}

export function serializeEndpointsForExtension(
  doc: OpenApiEndpointsDoc,
): Record<string, unknown> {
  return {
    apioraEndpointsVersion: APIORA_ENDPOINTS_VERSION,
    endpoints: doc.endpoints.map(cloneEndpointForSerialization),
  };
}

/** OpenAPI path keys must start with `/`. */
export function normalizeEndpointPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) {
    return "";
  }
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

export function listJourneyRoutes(
  endpointsDoc: OpenApiEndpointsDoc | null,
): Array<{ method: OpenApiHttpMethod; path: string; action: string }> {
  if (!endpointsDoc?.endpoints?.length) {
    return [];
  }

  return endpointsDoc.endpoints
    .filter((endpoint) => endpoint.path.trim())
    .map((endpoint) => ({
      method: endpoint.method,
      path: endpoint.path.trim(),
      action: endpoint.action,
    }));
}

/** Routes for Modeling explorer: Endpoints step first, then OpenAPI `paths` from Paths. */
export function listModelingExplorerRoutes(
  endpointsDoc: OpenApiEndpointsDoc | null,
  paths: Record<string, unknown> | null | undefined,
): Array<{ method: OpenApiHttpMethod; path: string; action: string }> {
  const fromEndpoints = listJourneyRoutes(endpointsDoc);
  if (fromEndpoints.length > 0) {
    return fromEndpoints;
  }

  return endpointsFromOpenApiPaths(paths)
    .filter((endpoint) => endpoint.path.trim())
    .map((endpoint) => ({
      method: endpoint.method,
      path: endpoint.path.trim(),
      action: endpoint.action,
    }));
}

export function httpBaseDisplayLabel(info: OpenApiInfoForm): string {
  const server = info.servers.find((entry) => entry.url.trim());
  if (!server) {
    return "https://api.example.com/v1";
  }
  return server.url.trim().replace(/\/+$/, "") || server.url.trim();
}

export function buildPathsFromEndpoints(
  endpoints: ApiEndpointForm[],
  security: OpenApiSecurityForm,
  modelingContext: EndpointOpenApiBuildContext = {},
): Record<string, unknown> {
  const paths: Record<string, unknown> = {};
  let errorSchemaRefForComponents = "";

  for (const endpoint of endpoints) {
    const method = endpoint.method.toLowerCase();
    const path = normalizeEndpointPath(endpoint.path);
    if (!method || !path) {
      continue;
    }

    if (!paths[path]) {
      paths[path] = {};
    }

    const pathItem = paths[path] as Record<string, unknown>;
    const operation = buildOperationFromEndpoint(endpoint, modelingContext);
    const errorSchemaRef = endpoint.errors.schemaRef.trim();
    if (errorSchemaRef && !errorSchemaRefForComponents) {
      errorSchemaRefForComponents = errorSchemaRef;
    }

    pathItem[method] = operation;
  }

  const withSecurity = applySecurityToPaths(paths, security.endpointOverrides);
  if (errorSchemaRefForComponents.startsWith("#/components/schemas/")) {
    return withSecurity;
  }

  return withSecurity;
}

export function mergeEndpointErrorSchemas(
  components: Record<string, unknown>,
  endpoints: ApiEndpointForm[],
): Record<string, unknown> {
  const merged = { ...components };
  const schemasRaw = merged["schemas"];
  const schemas =
    schemasRaw && typeof schemasRaw === "object" && !Array.isArray(schemasRaw)
      ? { ...(schemasRaw as Record<string, unknown>) }
      : {};

  for (const endpoint of endpoints) {
    const ref = endpoint.errors.schemaRef.trim();
    if (!ref.startsWith("#/components/schemas/")) {
      continue;
    }
    const name = ref.replace("#/components/schemas/", "").trim();
    if (!name || name in schemas) {
      continue;
    }
    schemas[name] = {
      type: "object",
      description: "Error envelope defined in Endpoints > Errors tab.",
    };
  }

  merged["schemas"] = schemas;
  return merged;
}

function buildOperationFromEndpoint(
  endpoint: ApiEndpointForm,
  modelingContext: EndpointOpenApiBuildContext = {},
): Record<string, unknown> {
  const parameters = [
    ...collectParamsForOpenApi("headers", endpoint),
    ...collectParamsForOpenApi("path", endpoint),
    ...collectParamsForOpenApi("query", endpoint),
  ];

  const requestBody = collectRequestBodyForOpenApi(endpoint, modelingContext);
  const responses = collectResponsesForOpenApi(endpoint, modelingContext);
  const errorMapping = endpoint.errors.mapping
    .map((row) => {
      const businessCode = row.businessCode.trim();
      if (!businessCode) {
        return null;
      }
      return {
        businessCode,
        http: row.http.trim(),
        message: row.message.trim(),
      };
    })
    .filter(Boolean);

  const operation: Record<string, unknown> = {
    summary: endpoint.action.trim() || `${endpoint.method} ${endpoint.path}`,
    deprecated: !!endpoint.deprecated,
    responses,
    "x-error-style": endpoint.errors.style,
    "x-error-mapping": errorMapping,
  };

  const tag = endpoint.tag.trim();
  if (tag) {
    operation["tags"] = [tag];
  }

  const description = endpoint.description.trim();
  if (description) {
    operation["description"] = description;
  }

  const operationId = endpoint.operationId.trim();
  if (operationId) {
    operation["operationId"] = operationId;
  }

  if (parameters.length > 0) {
    operation["parameters"] = parameters;
  }

  if (requestBody) {
    operation["requestBody"] = requestBody;
  }

  return operation;
}

function collectParamsForOpenApi(
  kind: EndpointParamKind,
  endpoint: ApiEndpointForm,
): Record<string, unknown>[] {
  const inMap: Record<EndpointParamKind, string> = {
    headers: "header",
    path: "path",
    query: "query",
  };

  const parameters: Record<string, unknown>[] = [];

  for (const row of endpoint.params[kind]) {
    const name = row.name.trim();
    if (!name) {
      continue;
    }

    parameters.push({
      name,
      in: inMap[kind],
      required: kind === "path" ? true : row.required,
      description: row.description.trim() || undefined,
      schema: { type: row.type || "string" },
    });
  }

  return parameters;
}

function collectRequestBodyForOpenApi(
  endpoint: ApiEndpointForm,
  modelingContext: EndpointOpenApiBuildContext = {},
): Record<string, unknown> | null {
  if (methodUsesRequestBody(endpoint.method)) {
    const key = endpointKeyFromParts(endpoint.method, endpoint.path);
    const modelingDoc =
      modelingContext.requestBodySchemas?.schemas[key] ?? null;
    const schema = buildOpenApiSchemaFromModelingEndpointDoc(modelingDoc);
    if (schema) {
      return {
        required: true,
        content: {
          "application/json": { schema },
        },
      };
    }
  }

  const content: Record<string, unknown> = {};

  for (const row of endpoint.io.inputs) {
    const contentType = row.contentType.trim();
    const modelRef = row.modelRef.trim();
    if (!contentType || !modelRef) {
      continue;
    }
    content[contentType] = { schema: { $ref: modelRef } };
  }

  if (Object.keys(content).length === 0) {
    return null;
  }

  return { required: true, content };
}

function collectResponsesForOpenApi(
  endpoint: ApiEndpointForm,
  modelingContext: EndpointOpenApiBuildContext = {},
): Record<string, unknown> {
  const responses: Record<string, unknown> = {};

  const key = endpointKeyFromParts(endpoint.method, endpoint.path);
  const modelingDoc = modelingContext.responseSchemas?.schemas[key] ?? null;
  const modelingSchema = buildOpenApiSchemaFromModelingEndpointDoc(modelingDoc);
  if (modelingSchema) {
    const httpCode = defaultResponseCodeForMethod(endpoint.method);
    responses[httpCode] = {
      description: "Response payload",
      content: {
        "application/json": { schema: modelingSchema },
      },
    };
  }

  for (const row of endpoint.io.outputs) {
    const httpCode = row.httpCode.trim();
    const modelRef = row.modelRef.trim();
    if (!httpCode) {
      continue;
    }

    responses[httpCode] = {
      description:
        row.responseType === "error" ? "Error response" : "Success response",
      ...(modelRef
        ? {
            content: {
              "application/json": { schema: { $ref: modelRef } },
            },
          }
        : {}),
    };
  }

  const errorsContentType =
    endpoint.errors.contentType.trim() || "application/problem+json";
  const errorsSchemaRef = endpoint.errors.schemaRef.trim();

  for (const row of endpoint.errors.http) {
    const code = row.code.trim();
    const meaning = row.meaning.trim();
    if (!code) {
      continue;
    }

    const existing = (responses[code] as
      | Record<string, unknown>
      | undefined) ?? {
      description: meaning || "Error response",
    };

    if (errorsSchemaRef) {
      const content =
        (existing["content"] as Record<string, unknown> | undefined) ?? {};
      content[errorsContentType] = { schema: { $ref: errorsSchemaRef } };
      existing["content"] = content;
    } else if (meaning && !existing["description"]) {
      existing["description"] = meaning;
    }

    responses[code] = existing;
  }

  return responses;
}

function endpointsFromOpenApiPaths(pathsRaw: unknown): ApiEndpointForm[] {
  if (!pathsRaw || typeof pathsRaw !== "object" || Array.isArray(pathsRaw)) {
    return [];
  }

  const endpoints: ApiEndpointForm[] = [];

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
      const endpoint = createEmptyEndpoint(readString(op["summary"]));
      endpoint.path = path;
      endpoint.method = method;
      endpoint.description = readString(op["description"]);
      endpoint.deprecated = !!op["deprecated"];
      hydrateEndpointFromOperation(endpoint, op);
      syncEndpointPathParamsFromTemplate(endpoint);
      endpoints.push(endpoint);
    }
  }

  return endpoints;
}

function hydrateEndpointFromOperation(
  endpoint: ApiEndpointForm,
  operation: Record<string, unknown>,
): void {
  endpoint.operationId = readString(operation["operationId"]);
  if (!endpoint.tag.trim()) {
    endpoint.tag = readFirstOperationTag(operation["tags"]);
  }

  const parameters = operation["parameters"];
  if (Array.isArray(parameters)) {
    for (const entry of parameters) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        continue;
      }
      const param = entry as Record<string, unknown>;
      const location = readString(param["in"]);
      const kind =
        location === "header"
          ? "headers"
          : location === "path"
            ? "path"
            : location === "query"
              ? "query"
              : null;
      if (!kind) {
        continue;
      }

      const schema =
        param["schema"] &&
        typeof param["schema"] === "object" &&
        !Array.isArray(param["schema"])
          ? (param["schema"] as Record<string, unknown>)
          : null;

      endpoint.params[kind].push({
        name: readString(param["name"]),
        type: parseParamType(schema?.["type"]),
        required: kind === "path" ? true : !!param["required"],
        description: readString(param["description"]),
      });
    }
  }

  const requestBody = operation["requestBody"];
  if (
    requestBody &&
    typeof requestBody === "object" &&
    !Array.isArray(requestBody)
  ) {
    const content = (requestBody as Record<string, unknown>)["content"];
    if (content && typeof content === "object" && !Array.isArray(content)) {
      for (const [contentType, media] of Object.entries(
        content as Record<string, unknown>,
      )) {
        if (!media || typeof media !== "object" || Array.isArray(media)) {
          continue;
        }
        const schema = (media as Record<string, unknown>)["schema"];
        const ref =
          schema &&
          typeof schema === "object" &&
          !Array.isArray(schema) &&
          typeof (schema as Record<string, unknown>)["$ref"] === "string"
            ? String((schema as Record<string, unknown>)["$ref"])
            : "";
        endpoint.io.inputs.push({
          contentType,
          modelRef: ref,
        });
      }
    }
  }

  const responses = operation["responses"];
  if (responses && typeof responses === "object" && !Array.isArray(responses)) {
    for (const [httpCode, response] of Object.entries(
      responses as Record<string, unknown>,
    )) {
      if (
        !response ||
        typeof response !== "object" ||
        Array.isArray(response)
      ) {
        continue;
      }
      const resp = response as Record<string, unknown>;
      const content = resp["content"];
      let modelRef = "";
      if (content && typeof content === "object" && !Array.isArray(content)) {
        for (const media of Object.values(content as Record<string, unknown>)) {
          if (!media || typeof media !== "object" || Array.isArray(media)) {
            continue;
          }
          const schema = (media as Record<string, unknown>)["schema"];
          if (
            schema &&
            typeof schema === "object" &&
            !Array.isArray(schema) &&
            typeof (schema as Record<string, unknown>)["$ref"] === "string"
          ) {
            modelRef = String((schema as Record<string, unknown>)["$ref"]);
            break;
          }
        }
      }

      const codeNum = Number(httpCode);
      endpoint.io.outputs.push({
        httpCode,
        responseType: codeNum >= 400 ? "error" : "success",
        modelRef,
      });
    }
  }

  const errorStyle = readString(operation["x-error-style"]);
  if (errorStyle === "rfc7807" || errorStyle === "custom") {
    endpoint.errors.style = errorStyle;
  }

  const mappingRaw = operation["x-error-mapping"];
  if (Array.isArray(mappingRaw) && mappingRaw.length > 0) {
    endpoint.errors.mapping = mappingRaw
      .map((entry) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          return null;
        }
        const row = entry as Record<string, unknown>;
        return {
          businessCode: readString(row["businessCode"]),
          http: readString(row["http"]),
          message: readString(row["message"]),
        };
      })
      .filter((row): row is EndpointErrorMappingRow => row !== null);
  }
}

function parseEndpointsPayload(raw: unknown): OpenApiEndpointsDoc {
  const base = createEmptyEndpointsDoc();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return base;
  }

  const record = raw as Record<string, unknown>;
  const version = record["apioraEndpointsVersion"];
  if (typeof version === "number" && Number.isFinite(version)) {
    base.apioraEndpointsVersion = version;
  }

  const listRaw = record["endpoints"];
  if (!Array.isArray(listRaw)) {
    return base;
  }

  const endpoints = listRaw
    .map((entry) => parseEndpointEntry(entry))
    .filter((endpoint): endpoint is ApiEndpointForm => endpoint !== null);

  base.endpoints = endpoints;
  return base;
}

function parseEndpointEntry(entry: unknown): ApiEndpointForm | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return null;
  }

  const record = entry as Record<string, unknown>;
  const methodRaw = readString(record["method"]).toUpperCase();
  const method = OPENAPI_HTTP_METHODS.includes(methodRaw as OpenApiHttpMethod)
    ? (methodRaw as OpenApiHttpMethod)
    : "GET";

  const endpoint: ApiEndpointForm = {
    id: readString(record["id"]) || nextEndpointId(),
    method,
    path: readString(record["path"]),
    deprecated: !!record["deprecated"],
    action: readString(record["action"]),
    description: readString(record["description"]),
    operationId: readString(record["operationId"]),
    tag: readString(record["tag"]),
    params: {
      headers: [],
      path: [],
      query: [],
    },
    io: { inputs: [], outputs: [] },
    errors: createDefaultEndpointErrors(),
  };

  const paramsRaw = record["params"];
  if (paramsRaw && typeof paramsRaw === "object" && !Array.isArray(paramsRaw)) {
    const params = paramsRaw as Record<string, unknown>;
    endpoint.params.headers = parseParamRows(params["headers"]);
    endpoint.params.path = parseParamRows(params["path"]);
    endpoint.params.query = parseParamRows(params["query"]);
  }

  const ioRaw = record["io"];
  if (ioRaw && typeof ioRaw === "object" && !Array.isArray(ioRaw)) {
    const io = ioRaw as Record<string, unknown>;
    endpoint.io.inputs = parseIoInputs(io["inputs"]);
    endpoint.io.outputs = parseIoOutputs(io["outputs"]);
  }

  const errorsRaw = record["errors"];
  if (errorsRaw && typeof errorsRaw === "object" && !Array.isArray(errorsRaw)) {
    endpoint.errors = parseErrors(errorsRaw as Record<string, unknown>);
  }

  syncEndpointPathParamsFromTemplate(endpoint);
  return endpoint;
}

function parseParamRows(raw: unknown): EndpointParamRow[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return null;
      }
      const row = entry as Record<string, unknown>;
      const modelingParameterId = readString(row["modelingParameterId"]);
      return {
        name: readString(row["name"]),
        type: parseParamType(row["type"]),
        required: !!row["required"],
        description: readString(row["description"]),
        ...(modelingParameterId ? { modelingParameterId } : {}),
      };
    })
    .filter((row): row is EndpointParamRow => row !== null);
}

function parseIoInputs(raw: unknown): EndpointIoInputRow[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return null;
      }
      const row = entry as Record<string, unknown>;
      return {
        contentType: readString(row["contentType"]) || "application/json",
        modelRef: readString(row["modelRef"]),
      };
    })
    .filter((row): row is EndpointIoInputRow => row !== null);
}

function parseIoOutputs(raw: unknown): EndpointIoOutputRow[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return null;
      }
      const row = entry as Record<string, unknown>;
      const responseTypeRaw = readString(row["responseType"]);
      return {
        httpCode: readString(row["httpCode"]),
        responseType: responseTypeRaw === "error" ? "error" : "success",
        modelRef: readString(row["modelRef"]),
      };
    })
    .filter((row): row is EndpointIoOutputRow => row !== null);
}

function parseErrors(record: Record<string, unknown>): EndpointErrorsForm {
  const base = createDefaultEndpointErrors();
  const style = readString(record["style"]);
  if (style === "rfc7807" || style === "custom") {
    base.style = style;
  }
  base.schemaRef = readString(record["schemaRef"]);
  base.contentType = readString(record["contentType"]) || base.contentType;

  const httpRaw = record["http"];
  if (Array.isArray(httpRaw)) {
    base.http = httpRaw
      .map((entry) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          return null;
        }
        const row = entry as Record<string, unknown>;
        return {
          code: readString(row["code"]),
          meaning: readString(row["meaning"]),
        };
      })
      .filter((row): row is EndpointErrorHttpRow => row !== null);
  }

  const mappingRaw = record["mapping"];
  if (Array.isArray(mappingRaw)) {
    base.mapping = mappingRaw
      .map((entry) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          return null;
        }
        const row = entry as Record<string, unknown>;
        return {
          businessCode: readString(row["businessCode"]),
          http: readString(row["http"]),
          message: readString(row["message"]),
        };
      })
      .filter((row): row is EndpointErrorMappingRow => row !== null);
  }

  return base;
}

function readFirstOperationTag(tags: unknown): string {
  if (!Array.isArray(tags)) {
    return "";
  }

  for (const entry of tags) {
    const name = String(entry ?? "").trim();
    if (name) {
      return name;
    }
  }

  return "";
}

function applyOperationTagsFromOpenApiPaths(
  endpoints: ApiEndpointForm[],
  pathsRaw: unknown,
): void {
  if (!pathsRaw || typeof pathsRaw !== "object" || Array.isArray(pathsRaw)) {
    return;
  }

  const paths = pathsRaw as Record<string, unknown>;
  for (const endpoint of endpoints) {
    if (endpoint.tag.trim()) {
      continue;
    }

    const pathKey = normalizeEndpointPath(endpoint.path);
    const item = paths[pathKey] ?? paths[endpoint.path];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }

    const operation = (item as Record<string, unknown>)[
      endpoint.method.toLowerCase()
    ];
    if (!operation || typeof operation !== "object" || Array.isArray(operation)) {
      continue;
    }

    endpoint.tag = readFirstOperationTag(
      (operation as Record<string, unknown>)["tags"],
    );
  }
}

export function documentTagsFromEndpoints(
  endpoints: ApiEndpointForm[],
  existing?: { name: string; description?: string }[],
): { name: string; description?: string }[] | undefined {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const endpoint of endpoints) {
    const name = endpoint.tag.trim();
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    names.push(name);
  }

  if (names.length === 0) {
    return undefined;
  }

  const existingByName = new Map(
    (existing ?? []).map((tag) => [tag.name, tag] as const),
  );
  return names.map((name) => existingByName.get(name) ?? { name });
}

function parseParamType(value: unknown): EndpointParamType {
  const raw = readString(value);
  if (raw === "number" || raw === "integer" || raw === "boolean") {
    return raw;
  }
  return "string";
}

function cloneEndpointForSerialization(
  endpoint: ApiEndpointForm,
): Record<string, unknown> {
  return JSON.parse(JSON.stringify(endpoint)) as Record<string, unknown>;
}

function syncEndpointIdCounterFromList(endpoints: ApiEndpointForm[]): void {
  let max = 0;
  for (const endpoint of endpoints) {
    const match = String(endpoint.id || "").match(/^ep-(\d+)$/);
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  resetEndpointIdCounter(max);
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
