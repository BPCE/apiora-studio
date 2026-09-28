import {
  buildOpenApiSchemaFromModelingEndpointDoc,
  endpointKeyFromParts,
  methodUsesRequestBody,
} from './modeling-endpoint-schema';
import { applySecurityToPaths, type OpenApiSecurityForm } from './security';
import {
  normalizeEndpointPath,
  resolveEndpointErrorHttpCode,
  resolveEndpointSuccessHttpCode,
} from './endpoints-form';
import { httpStatusLabel, isErrorHttpStatusCode } from './http-status';
import type {
  ApiEndpointForm,
  EndpointOpenApiBuildContext,
  EndpointParamKind,
} from './endpoints-types';

export function buildPathsFromEndpoints(
  endpoints: ApiEndpointForm[],
  security: OpenApiSecurityForm,
  modelingContext: EndpointOpenApiBuildContext = {},
): Record<string, unknown> {
  const paths: Record<string, unknown> = {};
  let errorSchemaRefForComponents = '';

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
  if (errorSchemaRefForComponents.startsWith('#/components/schemas/')) {
    return withSecurity;
  }

  return withSecurity;
}

export function mergeEndpointErrorSchemas(
  components: Record<string, unknown>,
  endpoints: ApiEndpointForm[],
): Record<string, unknown> {
  const merged = { ...components };
  const schemasRaw = merged['schemas'];
  const schemas =
    schemasRaw && typeof schemasRaw === 'object' && !Array.isArray(schemasRaw)
      ? { ...(schemasRaw as Record<string, unknown>) }
      : {};

  for (const endpoint of endpoints) {
    const ref = endpoint.errors.schemaRef.trim();
    if (!ref.startsWith('#/components/schemas/')) {
      continue;
    }
    const name = ref.replace('#/components/schemas/', '').trim();
    if (!name || name in schemas) {
      continue;
    }
    schemas[name] = {
      type: 'object',
      description: 'Error envelope defined in Endpoints > Errors tab.',
    };
  }

  merged['schemas'] = schemas;
  return merged;
}

function buildOperationFromEndpoint(
  endpoint: ApiEndpointForm,
  modelingContext: EndpointOpenApiBuildContext = {},
): Record<string, unknown> {
  const parameters = [
    ...collectParamsForOpenApi('headers', endpoint),
    ...collectParamsForOpenApi('path', endpoint),
    ...collectParamsForOpenApi('query', endpoint),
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

  const tag = endpoint.tag.trim();
  const operation: Record<string, unknown> = {};
  if (tag) {
    operation['tags'] = [tag];
  }
  operation['summary'] = endpoint.action.trim() || `${endpoint.method} ${endpoint.path}`;
  if (endpoint.deprecated) {
    operation['deprecated'] = true;
  }
  operation['responses'] = responses;
  operation['x-error-style'] = endpoint.errors.style;
  operation['x-error-mapping'] = errorMapping;

  const description = endpoint.description.trim();
  if (description) {
    operation['description'] = description;
  }

  const operationId = endpoint.operationId.trim();
  if (operationId) {
    operation['operationId'] = operationId;
  }

  if (parameters.length > 0) {
    operation['parameters'] = parameters;
  }

  if (requestBody) {
    operation['requestBody'] = requestBody;
  }

  return operation;
}

function collectParamsForOpenApi(
  kind: EndpointParamKind,
  endpoint: ApiEndpointForm,
): Record<string, unknown>[] {
  const inMap: Record<EndpointParamKind, string> = {
    headers: 'header',
    path: 'path',
    query: 'query',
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
      required: kind === 'path' ? true : row.required,
      description: row.description.trim() || undefined,
      schema: { type: row.type || 'string' },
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
    const modelingDoc = modelingContext.requestBodySchemas?.schemas[key] ?? null;
    const schema = buildOpenApiSchemaFromModelingEndpointDoc(modelingDoc);
    if (schema) {
      return {
        required: true,
        content: {
          'application/json': { schema },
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
  const successHttpCode = resolveEndpointSuccessHttpCode(endpoint);
  const errorHttpCode = resolveEndpointErrorHttpCode(endpoint);
  if (modelingSchema) {
    responses[successHttpCode] = {
      description: httpStatusLabel(successHttpCode) || 'Response payload',
      content: {
        'application/json': { schema: modelingSchema },
      },
    };
    if (errorHttpCode && errorHttpCode !== successHttpCode) {
      responses[errorHttpCode] = {
        description: httpStatusLabel(errorHttpCode) || 'Error response',
        content: {
          'application/json': { schema: modelingSchema },
        },
      };
    }
  }

  for (const row of endpoint.io.outputs) {
    const httpCode = row.httpCode.trim();
    const modelRef = row.modelRef.trim();
    if (!httpCode) {
      continue;
    }
    // Errors tab (`errors.http`) is the authority for 4xx/5xx — ignore stale error outputs.
    if (row.responseType === 'error' || isErrorHttpStatusCode(httpCode)) {
      continue;
    }
    if (httpCode === successHttpCode && modelingSchema && !modelRef) {
      continue;
    }

    responses[httpCode] = {
      description: 'Success response',
      ...(modelRef
        ? {
            content: {
              'application/json': { schema: { $ref: modelRef } },
            },
          }
        : {}),
    };
  }

  const errorsContentType = endpoint.errors.contentType.trim() || 'application/problem+json';
  const errorsSchemaRef = endpoint.errors.schemaRef.trim();

  for (const row of endpoint.errors.http) {
    const code = row.code.trim();
    const meaning = row.meaning.trim();
    if (!code) {
      continue;
    }

    const existing = (responses[code] as Record<string, unknown> | undefined) ?? {
      description: meaning || httpStatusLabel(code) || 'Error response',
    };

    if (errorsSchemaRef) {
      const content = (existing['content'] as Record<string, unknown> | undefined) ?? {};
      content[errorsContentType] = { schema: { $ref: errorsSchemaRef } };
      existing['content'] = content;
    } else if (meaning && !existing['description']) {
      existing['description'] = meaning;
    }

    responses[code] = existing;
  }

  return responses;
}
