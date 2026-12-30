import { readSpecDocument } from './spec-yaml';

import { canonicalizeSpecDocument } from './spec-adapter';
import type { OpenApiInfoForm } from './info';
import {
  OPENAPI_HTTP_METHODS,
  listOpenApiPathMethods,
  parsePathsFromOpenApiPathsObject,
  type OpenApiHttpMethod,
} from './paths';
import { httpStatusLabel, isErrorHttpStatusCode } from './http-status';
import {
  createDefaultEndpointErrors,
  createEmptyEndpoint,
  createEmptyEndpointsDoc,
  nextEndpointId,
  normalizeEndpointPath,
  resetEndpointIdCounter,
  syncEndpointPathParamsFromTemplate,
} from './endpoints-form';
import {
  APIORA_ENDPOINTS_EXTENSION_KEY,
  APIORA_ENDPOINTS_VERSION,
  type ApiEndpointForm,
  type EndpointErrorHttpRow,
  type EndpointErrorMappingRow,
  type EndpointErrorsForm,
  type EndpointIoInputRow,
  type EndpointIoOutputRow,
  type EndpointParamRow,
  type EndpointParamType,
  type OpenApiEndpointsDoc,
} from './endpoints-types';

export function parseEndpointsFromOpenApiYaml(content: string): OpenApiEndpointsDoc {
  return parseEndpointsFromDocument(readSpecDocument(content, 'default'));
}

export function parseEndpointsFromDocument(
  doc: Record<string, unknown> | null,
): OpenApiEndpointsDoc {
  if (!doc) {
    return createEmptyEndpointsDoc();
  }

  if (APIORA_ENDPOINTS_EXTENSION_KEY in doc) {
    const fromExtension = parseEndpointsPayload(doc[APIORA_ENDPOINTS_EXTENSION_KEY]);
    applyOperationTagsFromOpenApiPaths(fromExtension.endpoints, doc['paths']);
    const nativeOrder = new Map(
      parsePathsFromOpenApiPathsObject(doc['paths']).map((row, index) => [
        `${row.method}:${row.path}`,
        index,
      ]),
    );
    // A targeted save may only carry private details for the edited operations.
    // Allocate derived IDs after reserving the persisted ones.
    syncEndpointIdCounterFromList(fromExtension.endpoints);
    const stored = new Set(fromExtension.endpoints.map((row) => row.method + ':' + row.path));
    if (
      stored.size > 0 &&
      stored.size < nativeOrder.size &&
      [...stored].every((key) => nativeOrder.has(key))
    ) {
      const native = endpointsFromOpenApiPaths(
        canonicalizeSpecDocument(doc)?.document['paths'] ?? doc['paths'],
      );
      fromExtension.endpoints.push(
        ...native.filter((row) => !stored.has(row.method + ':' + row.path)),
      );
    }
    // Studio payloads retain endpoint details, while native paths remain the ordering authority.
    fromExtension.endpoints.sort(
      (left, right) =>
        (nativeOrder.get(`${left.method}:${left.path}`) ?? Number.MAX_SAFE_INTEGER) -
        (nativeOrder.get(`${right.method}:${right.path}`) ?? Number.MAX_SAFE_INTEGER),
    );
    return fromExtension;
  }

  const fromPaths = endpointsFromOpenApiPaths(
    canonicalizeSpecDocument(doc)?.document['paths'] ?? doc['paths'],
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
    return 'https://api.example.com/v1';
  }
  return server.url.trim().replace(/\/+$/, '') || server.url.trim();
}

function endpointsFromOpenApiPaths(pathsRaw: unknown): ApiEndpointForm[] {
  if (!pathsRaw || typeof pathsRaw !== 'object' || Array.isArray(pathsRaw)) {
    return [];
  }

  const endpoints: ApiEndpointForm[] = [];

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
      const endpoint = createEmptyEndpoint(readString(op['summary']));
      endpoint.path = path;
      endpoint.method = method;
      endpoint.description = readString(op['description']);
      endpoint.deprecated = !!op['deprecated'];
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
  endpoint.operationId = readString(operation['operationId']);
  if (!endpoint.tag.trim()) {
    endpoint.tag = readFirstOperationTag(operation['tags']);
  }

  const parameters = operation['parameters'];
  if (Array.isArray(parameters)) {
    for (const entry of parameters) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        continue;
      }
      const param = entry as Record<string, unknown>;
      const location = readString(param['in']);
      const kind =
        location === 'header'
          ? 'headers'
          : location === 'path'
            ? 'path'
            : location === 'query'
              ? 'query'
              : null;
      if (!kind) {
        continue;
      }

      const schema =
        param['schema'] && typeof param['schema'] === 'object' && !Array.isArray(param['schema'])
          ? (param['schema'] as Record<string, unknown>)
          : null;

      endpoint.params[kind].push({
        name: readString(param['name']),
        type: parseParamType(schema?.['type']),
        required: kind === 'path' ? true : !!param['required'],
        description: readString(param['description']),
      });
    }
  }

  const requestBody = operation['requestBody'];
  if (requestBody && typeof requestBody === 'object' && !Array.isArray(requestBody)) {
    const content = (requestBody as Record<string, unknown>)['content'];
    if (content && typeof content === 'object' && !Array.isArray(content)) {
      for (const [contentType, media] of Object.entries(content as Record<string, unknown>)) {
        if (!media || typeof media !== 'object' || Array.isArray(media)) {
          continue;
        }
        const schema = (media as Record<string, unknown>)['schema'];
        const ref =
          schema &&
          typeof schema === 'object' &&
          !Array.isArray(schema) &&
          typeof (schema as Record<string, unknown>)['$ref'] === 'string'
            ? String((schema as Record<string, unknown>)['$ref'])
            : '';
        endpoint.io.inputs.push({
          contentType,
          modelRef: ref,
        });
      }
    }
  }

  const responses = operation['responses'];
  if (responses && typeof responses === 'object' && !Array.isArray(responses)) {
    for (const [httpCode, response] of Object.entries(responses as Record<string, unknown>)) {
      if (!response || typeof response !== 'object' || Array.isArray(response)) {
        continue;
      }
      const resp = response as Record<string, unknown>;
      const content = resp['content'];
      let modelRef = '';
      let contentType = '';
      if (content && typeof content === 'object' && !Array.isArray(content)) {
        for (const [mediaType, media] of Object.entries(content as Record<string, unknown>)) {
          if (!media || typeof media !== 'object' || Array.isArray(media)) {
            continue;
          }
          const schema = (media as Record<string, unknown>)['schema'];
          if (
            schema &&
            typeof schema === 'object' &&
            !Array.isArray(schema) &&
            typeof (schema as Record<string, unknown>)['$ref'] === 'string'
          ) {
            modelRef = String((schema as Record<string, unknown>)['$ref']);
            contentType = mediaType;
            break;
          }
          if (!contentType) {
            contentType = mediaType;
          }
        }
      }

      const isError = isErrorHttpStatusCode(httpCode);
      if (!isError) {
        endpoint.io.outputs.push({
          httpCode,
          responseType: 'success',
          modelRef,
        });
        continue;
      }

      const description = readString(resp['description']);
      endpoint.errors.http.push({
        code: httpCode,
        meaning: description || httpStatusLabel(httpCode),
        schemaRef: modelRef,
      });
      if (modelRef && !endpoint.errors.schemaRef.trim()) {
        endpoint.errors.schemaRef = modelRef;
      }
      if (contentType && endpoint.errors.contentType === 'application/problem+json') {
        // Keep Problem Details default unless the contract declares another media type.
        if (contentType !== 'application/problem+json') {
          endpoint.errors.contentType = contentType;
        }
      }
    }
  }

  const errorStyle = readString(operation['x-error-style']);
  if (errorStyle === 'rfc7807' || errorStyle === 'custom') {
    endpoint.errors.style = errorStyle;
  }

  const mappingRaw = operation['x-error-mapping'];
  if (Array.isArray(mappingRaw) && mappingRaw.length > 0) {
    endpoint.errors.mapping = mappingRaw
      .map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          return null;
        }
        const row = entry as Record<string, unknown>;
        return {
          businessCode: readString(row['businessCode']),
          http: readString(row['http']),
          message: readString(row['message']),
        };
      })
      .filter((row): row is EndpointErrorMappingRow => row !== null);
  }
}

function parseEndpointsPayload(raw: unknown): OpenApiEndpointsDoc {
  const base = createEmptyEndpointsDoc();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const record = raw as Record<string, unknown>;
  const version = record['apioraEndpointsVersion'];
  if (typeof version === 'number' && Number.isFinite(version)) {
    base.apioraEndpointsVersion = version;
  }

  const listRaw = record['endpoints'];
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
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return null;
  }

  const record = entry as Record<string, unknown>;
  const methodRaw = readString(record['method']).toUpperCase();
  const method = OPENAPI_HTTP_METHODS.includes(methodRaw as OpenApiHttpMethod)
    ? (methodRaw as OpenApiHttpMethod)
    : 'GET';

  const endpoint: ApiEndpointForm = {
    id: readString(record['id']) || nextEndpointId(),
    method,
    path: readString(record['path']),
    deprecated: !!record['deprecated'],
    action: readString(record['action']),
    description: readString(record['description']),
    operationId: readString(record['operationId']),
    tag: readString(record['tag']),
    params: {
      headers: [],
      path: [],
      query: [],
    },
    io: { inputs: [], outputs: [] },
    errors: createDefaultEndpointErrors(),
  };

  const paramsRaw = record['params'];
  if (paramsRaw && typeof paramsRaw === 'object' && !Array.isArray(paramsRaw)) {
    const params = paramsRaw as Record<string, unknown>;
    endpoint.params.headers = parseParamRows(params['headers']);
    endpoint.params.path = parseParamRows(params['path']);
    endpoint.params.query = parseParamRows(params['query']);
  }

  const ioRaw = record['io'];
  if (ioRaw && typeof ioRaw === 'object' && !Array.isArray(ioRaw)) {
    const io = ioRaw as Record<string, unknown>;
    endpoint.io.inputs = parseIoInputs(io['inputs']);
    endpoint.io.outputs = parseIoOutputs(io['outputs']);
  }

  const errorsRaw = record['errors'];
  if (errorsRaw && typeof errorsRaw === 'object' && !Array.isArray(errorsRaw)) {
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
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return null;
      }
      const row = entry as Record<string, unknown>;
      const modelingParameterId = readString(row['modelingParameterId']);
      return {
        name: readString(row['name']),
        type: parseParamType(row['type']),
        required: !!row['required'],
        description: readString(row['description']),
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
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return null;
      }
      const row = entry as Record<string, unknown>;
      return {
        contentType: readString(row['contentType']) || 'application/json',
        modelRef: readString(row['modelRef']),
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
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return null;
      }
      const row = entry as Record<string, unknown>;
      const responseTypeRaw = readString(row['responseType']);
      return {
        httpCode: readString(row['httpCode']),
        responseType: responseTypeRaw === 'error' ? 'error' : 'success',
        modelRef: readString(row['modelRef']),
      };
    })
    .filter((row): row is EndpointIoOutputRow => row !== null);
}

function parseErrors(record: Record<string, unknown>): EndpointErrorsForm {
  const base = createDefaultEndpointErrors();
  const style = readString(record['style']);
  if (style === 'rfc7807' || style === 'custom') {
    base.style = style;
  }
  base.schemaRef = readString(record['schemaRef']);
  base.contentType = readString(record['contentType']) || base.contentType;

  const httpRaw = record['http'];
  if (Array.isArray(httpRaw)) {
    base.http = httpRaw
      .map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          return null;
        }
        const row = entry as Record<string, unknown>;
        return {
          code: readString(row['code']),
          meaning: readString(row['meaning']),
          schemaRef: readString(row['schemaRef']),
        };
      })
      .filter((row): row is EndpointErrorHttpRow => row !== null);
  }

  // Legacy docs stored a single errors.schemaRef for every status — copy onto empty rows.
  if (base.schemaRef.trim()) {
    base.http = base.http.map((row) => ({
      ...row,
      schemaRef: row.schemaRef.trim() || base.schemaRef.trim(),
    }));
  }

  const mappingRaw = record['mapping'];
  if (Array.isArray(mappingRaw)) {
    base.mapping = mappingRaw
      .map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          return null;
        }
        const row = entry as Record<string, unknown>;
        return {
          businessCode: readString(row['businessCode']),
          http: readString(row['http']),
          message: readString(row['message']),
        };
      })
      .filter((row): row is EndpointErrorMappingRow => row !== null);
  }

  return base;
}

function readFirstOperationTag(tags: unknown): string {
  if (!Array.isArray(tags)) {
    return '';
  }

  for (const entry of tags) {
    const name = String(entry ?? '').trim();
    if (name) {
      return name;
    }
  }

  return '';
}

function applyOperationTagsFromOpenApiPaths(endpoints: ApiEndpointForm[], pathsRaw: unknown): void {
  if (!pathsRaw || typeof pathsRaw !== 'object' || Array.isArray(pathsRaw)) {
    return;
  }

  const paths = pathsRaw as Record<string, unknown>;
  for (const endpoint of endpoints) {
    if (endpoint.tag.trim()) {
      continue;
    }

    const pathKey = normalizeEndpointPath(endpoint.path);
    const item = paths[pathKey] ?? paths[endpoint.path];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }

    const operation = (item as Record<string, unknown>)[endpoint.method.toLowerCase()];
    if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
      continue;
    }

    endpoint.tag = readFirstOperationTag((operation as Record<string, unknown>)['tags']);
  }
}

/** Root OpenAPI `tags`: Info global tag (optional) + current operation tags only. */
export function buildDocumentTags(
  documentTag: string,
  endpoints: { tag?: string }[],
  existing?: { name: string; description?: string }[],
): { name: string; description?: string }[] | undefined {
  const existingByName = new Map((existing ?? []).map((tag) => [tag.name, tag] as const));
  const names: string[] = [];
  const seen = new Set<string>();

  const globalName = documentTag.trim();
  if (globalName) {
    names.push(globalName);
    seen.add(globalName);
  }

  for (const endpoint of endpoints) {
    const name = String(endpoint.tag ?? '').trim();
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    names.push(name);
  }

  if (names.length === 0) {
    return undefined;
  }

  return names.map((name) => existingByName.get(name) ?? { name });
}

export function documentTagsFromEndpoints(
  endpoints: ApiEndpointForm[],
  existing?: { name: string; description?: string }[],
  documentTag = '',
): { name: string; description?: string }[] | undefined {
  return buildDocumentTags(documentTag, endpoints, existing);
}

function parseParamType(value: unknown): EndpointParamType {
  const raw = readString(value);
  if (raw === 'number' || raw === 'integer' || raw === 'boolean') {
    return raw;
  }
  return 'string';
}

function syncEndpointIdCounterFromList(endpoints: ApiEndpointForm[]): void {
  let max = 0;
  for (const endpoint of endpoints) {
    const match = String(endpoint.id || '').match(/^ep-(\d+)$/);
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  resetEndpointIdCounter(max);
}

function readString(value: unknown): string {
  return value == null ? '' : String(value).trim();
}
