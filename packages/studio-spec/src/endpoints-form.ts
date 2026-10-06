import {
  extractPathTemplateParamNames,
  normalizeOpenApiPath,
  type OpenApiHttpMethod,
  type OpenApiPathRowForm,
} from './paths';
import {
  APIORA_ENDPOINTS_VERSION,
  type ApiEndpointForm,
  type EndpointErrorHttpRow,
  type EndpointErrorsForm,
  type EndpointIoOutputRow,
  type OpenApiEndpointsDoc,
} from './endpoints-types';
import {
  httpStatusLabel,
  isErrorHttpStatusCode,
  OPENAPI_ERROR_STATUS_OPTIONS,
} from './http-status';
import { defaultResponseCodeForMethod } from './modeling-endpoint-schema';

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
  if (m === 'GET') {
    return 'endpoints-method--get';
  }
  if (m === 'POST') {
    return 'endpoints-method--post';
  }
  if (m === 'PUT') {
    return 'endpoints-method--put';
  }
  if (m === 'PATCH') {
    return 'endpoints-method--patch';
  }
  if (m === 'DELETE') {
    return 'endpoints-method--delete';
  }
  return 'endpoints-method--default';
}

export function createDefaultEndpointErrors(): EndpointErrorsForm {
  return {
    style: 'rfc7807',
    schemaRef: '',
    contentType: 'application/problem+json',
    http: [],
    mapping: [],
  };
}

export function createEmptyEndpoint(goal = ''): ApiEndpointForm {
  return {
    id: nextEndpointId(),
    method: 'GET',
    deprecated: false,
    action: goal,
    description: '',
    operationId: '',
    tag: '',
    path: '',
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
    { method: 'GET', action: 'List users', path: '/users' },
    { method: 'GET', action: 'Get user by id', path: '/users/{userId}' },
    { method: 'POST', action: 'Create user', path: '/users' },
    { method: 'PUT', action: 'Replace user', path: '/users/{userId}' },
    { method: 'PATCH', action: 'Update user', path: '/users/{userId}' },
    { method: 'DELETE', action: 'Delete user', path: '/users/{userId}' },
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

export function endpointsFromPathRows(rows: OpenApiPathRowForm[]): ApiEndpointForm[] {
  return rows
    .filter((row) => (row.path ?? '').trim())
    .map((row) => {
      const endpoint = createEmptyEndpoint((row.action ?? '').trim());
      endpoint.method = row.method;
      endpoint.path = (row.path ?? '').trim();
      endpoint.tag = (row.tag ?? '').trim();
      syncEndpointPathParamsFromTemplate(endpoint);
      return endpoint;
    });
}

/** Align `params.path` with `{tokens}` in the path. Template is the source of truth. */
export function syncEndpointPathParamsFromTemplate(endpoint: ApiEndpointForm): void {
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
      type: 'string',
      required: true,
      description: '',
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
  const concrete = rows.filter((row) => (row.path ?? '').trim());
  if (concrete.length === 0) {
    return [];
  }

  const used = new Set<string>();
  const result: ApiEndpointForm[] = [];

  for (const row of concrete) {
    const path = (row.path ?? '').trim();
    const action = (row.action ?? '').trim();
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
    const tag = (row.tag ?? '').trim();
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
    (endpoint) => endpoint.method === method && normalizeEndpointPath(endpoint.path) === normalized,
  );
  if (exact) {
    return exact;
  }

  const staticKey = pathStaticKey(path);
  const staticMatches = unused.filter(
    (endpoint) => endpoint.method === method && pathStaticKey(endpoint.path) === staticKey,
  );
  if (staticMatches.length === 1) {
    return staticMatches[0];
  }

  if (!action) {
    return undefined;
  }
  const actionMatches = unused.filter(
    (endpoint) => endpoint.method === method && endpoint.action.trim() === action,
  );
  return actionMatches.length === 1 ? actionMatches[0] : undefined;
}

function pathStaticKey(path: string): string {
  const parts = normalizeEndpointPath(path)
    .split('/')
    .filter(Boolean)
    .filter((segment) => !/^\{[^{}]+\}$/.test(segment));
  return `/${parts.join('/')}`;
}

export function serializeEndpointsForExtension(doc: OpenApiEndpointsDoc): Record<string, unknown> {
  return {
    apioraEndpointsVersion: APIORA_ENDPOINTS_VERSION,
    endpoints: doc.endpoints.map(cloneEndpointForSerialization),
  };
}

/** OpenAPI path keys must start with `/`. */
export function normalizeEndpointPath(path: string): string {
  return normalizeOpenApiPath(path);
}

function primaryOutputRowIndex(outputs: EndpointIoOutputRow[]): number {
  const success = outputs.findIndex((row) => row.responseType !== 'error' && row.httpCode.trim());
  if (success >= 0) {
    return success;
  }
  return outputs.findIndex((row) => row.httpCode.trim());
}

export function resolveEndpointSuccessHttpCode(endpoint: ApiEndpointForm): string {
  const index = primaryOutputRowIndex(endpoint.io.outputs);
  if (index >= 0) {
    return (
      endpoint.io.outputs[index]?.httpCode.trim() || defaultResponseCodeForMethod(endpoint.method)
    );
  }
  return defaultResponseCodeForMethod(endpoint.method);
}

export function setEndpointSuccessHttpCode(
  endpoint: ApiEndpointForm,
  httpCode: string,
): ApiEndpointForm {
  const code = httpCode.trim();
  const outputs = [...endpoint.io.outputs];
  const index = primaryOutputRowIndex(outputs);
  const responseType = isErrorHttpStatusCode(code) ? 'error' : 'success';
  const current = index >= 0 ? outputs[index] : undefined;
  if (current) {
    outputs[index] = { ...current, httpCode: code, responseType };
  } else if (code) {
    const row: EndpointIoOutputRow = {
      httpCode: code,
      responseType,
      modelRef: '',
    };
    outputs.unshift(row);
  }

  return {
    ...endpoint,
    io: {
      ...endpoint.io,
      outputs,
    },
  };
}

export function listEndpointErrorHttpRows(endpoint: ApiEndpointForm): EndpointErrorHttpRow[] {
  const rows = endpoint.errors.http
    .filter((entry) => entry.code.trim())
    .map((entry) => ({
      code: entry.code,
      meaning: entry.meaning,
      schemaRef: entry.schemaRef?.trim() ?? '',
    }));
  if (rows.length > 0) {
    return rows;
  }
  return [
    {
      code: '400',
      meaning: httpStatusLabel('400'),
      schemaRef: '',
    },
  ];
}

/** Per-row model, falling back to the legacy shared `errors.schemaRef`. */
export function resolveEndpointErrorRowSchemaRef(
  endpoint: ApiEndpointForm,
  row: EndpointErrorHttpRow,
): string {
  return row.schemaRef.trim() || endpoint.errors.schemaRef.trim();
}

export function addEndpointErrorHttpRow(endpoint: ApiEndpointForm): ApiEndpointForm {
  const rows = listEndpointErrorHttpRows(endpoint).map((entry) => ({ ...entry }));
  const used = new Set(rows.map((entry) => entry.code));
  const next = OPENAPI_ERROR_STATUS_OPTIONS.find((option) => !used.has(option.code));
  if (!next) {
    return endpoint;
  }
  rows.push({
    code: next.code,
    meaning: next.label,
    schemaRef: '',
  });
  return writeEndpointErrorHttpRows(endpoint, rows);
}

export function updateEndpointErrorHttpRow(
  endpoint: ApiEndpointForm,
  index: number,
  httpCode: string,
): ApiEndpointForm {
  const code = httpCode.trim();
  const rows = listEndpointErrorHttpRows(endpoint).map((entry) => ({ ...entry }));
  if (!code || !rows[index]) {
    return endpoint;
  }
  rows[index] = {
    ...rows[index]!,
    code,
    meaning: httpStatusLabel(code),
  };
  return writeEndpointErrorHttpRows(endpoint, rows);
}

export function updateEndpointErrorHttpRowSchemaRef(
  endpoint: ApiEndpointForm,
  index: number,
  schemaRef: string,
): ApiEndpointForm {
  const shared = endpoint.errors.schemaRef.trim();
  // Materialize the legacy shared fallback onto every row so editing one status
  // does not leave the others still reading the shared value.
  const rows = listEndpointErrorHttpRows(endpoint).map((entry) => ({
    ...entry,
    schemaRef: entry.schemaRef.trim() || shared,
  }));
  if (!rows[index]) {
    return endpoint;
  }
  rows[index] = {
    ...rows[index]!,
    schemaRef: schemaRef.trim(),
  };
  return writeEndpointErrorHttpRows(endpoint, rows);
}

export function removeEndpointErrorHttpRow(
  endpoint: ApiEndpointForm,
  index: number,
): ApiEndpointForm {
  const rows = listEndpointErrorHttpRows(endpoint);
  if (rows.length <= 1 || !rows[index]) {
    return endpoint;
  }
  return writeEndpointErrorHttpRows(
    endpoint,
    rows.filter((_, rowIndex) => rowIndex !== index),
  );
}

function writeEndpointErrorHttpRows(
  endpoint: ApiEndpointForm,
  http: EndpointErrorHttpRow[],
): ApiEndpointForm {
  const errorCodes = new Set(http.map((row) => row.code.trim()).filter(Boolean));
  const outputs = endpoint.io.outputs.filter((row) => {
    const code = row.httpCode.trim();
    if (!code) {
      return true;
    }
    if (row.responseType === 'error' || isErrorHttpStatusCode(code)) {
      return errorCodes.has(code);
    }
    return true;
  });

  return {
    ...endpoint,
    io: {
      ...endpoint.io,
      outputs,
    },
    errors: {
      ...endpoint.errors,
      http,
    },
  };
}

export function resolveEndpointErrorHttpCode(endpoint: ApiEndpointForm): string {
  const row = endpoint.errors.http.find((entry) => entry.code.trim());
  if (row) {
    return row.code.trim();
  }
  return '400';
}

export function setEndpointErrorHttpCode(
  endpoint: ApiEndpointForm,
  httpCode: string,
): ApiEndpointForm {
  const code = httpCode.trim() || '400';
  return {
    ...endpoint,
    errors: {
      ...endpoint.errors,
      http: [
        {
          code,
          meaning: httpStatusLabel(code),
          schemaRef: endpoint.errors.schemaRef.trim(),
        },
      ],
    },
  };
}

function cloneEndpointForSerialization(endpoint: ApiEndpointForm): Record<string, unknown> {
  return JSON.parse(JSON.stringify(endpoint)) as Record<string, unknown>;
}
