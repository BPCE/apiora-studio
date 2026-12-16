import { describe, expect, it } from 'vitest';

import { dump } from 'js-yaml';

import {
  APIORA_ENDPOINTS_EXTENSION_KEY,
  buildPathsFromEndpoints,
  createEmptyEndpoint,
  documentTagsFromEndpoints,
  endpointsFromPathRows,
  listModelingExplorerRoutes,
  parseEndpointsFromOpenApiYaml,
  reconcileEndpointsWithPathRows,
  addEndpointErrorHttpRow,
  listEndpointErrorHttpRows,
  removeEndpointErrorHttpRow,
  resolveEndpointErrorHttpCode,
  resolveEndpointErrorRowSchemaRef,
  resolveEndpointSuccessHttpCode,
  serializeEndpointsForExtension,
  setEndpointErrorHttpCode,
  updateEndpointErrorHttpRow,
  updateEndpointErrorHttpRowSchemaRef,
  setEndpointSuccessHttpCode,
} from './endpoints';
import {
  createEmptyModelingEndpointSchemaDoc,
  endpointKeyFromParts,
} from './modeling-endpoint-schema';
import { createEmptyModelingEndpointSchemasDoc } from './modeling-endpoint-schemas';
import { createEmptyModelingField, normalizeModelingField } from './modeling';
import { createEmptySecurityForm } from './security';

it('derives endpoint order from native paths while preserving stored endpoint identities and details', () => {
  const customer = createEmptyEndpoint('Customers');
  customer.path = '/customers';
  customer.method = 'POST';
  customer.description = 'Stored customer configuration';
  const payment = createEmptyEndpoint('Payments');
  payment.path = '/payments';
  payment.method = 'GET';
  payment.operationId = 'listPayments';
  const yaml = dump({
    openapi: '3.1.0',
    info: { title: 'Customer API', version: '1.0.0' },
    paths: { '/payments': { get: { responses: {} } }, '/customers': { post: { responses: {} } } },
    [APIORA_ENDPOINTS_EXTENSION_KEY]: serializeEndpointsForExtension({
      apioraEndpointsVersion: 1,
      endpoints: [customer, payment],
    }),
  });
  const parsed = parseEndpointsFromOpenApiYaml(yaml);
  expect(parsed.endpoints.map((endpoint) => endpoint.id)).toEqual([payment.id, customer.id]);
  expect(parsed.endpoints[0]?.operationId).toBe('listPayments');
  expect(parsed.endpoints[1]?.description).toBe('Stored customer configuration');
});

describe('openapi-spec-endpoints', () => {
  it('serializes endpoints extension', () => {
    const endpoint = createEmptyEndpoint('List users');
    endpoint.path = '/users';
    const payload = serializeEndpointsForExtension({
      apioraEndpointsVersion: 1,
      endpoints: [endpoint],
    });
    expect(payload['endpoints']).toHaveLength(1);
  });

  it('serializes an explicit empty endpoints extension', () => {
    expect(
      serializeEndpointsForExtension({
        apioraEndpointsVersion: 1,
        endpoints: [],
      }),
    ).toEqual({
      apioraEndpointsVersion: 1,
      endpoints: [],
    });
  });

  it('keeps an explicit empty endpoints extension on parse', () => {
    const yaml = dump({
      openapi: '3.0.3',
      info: { title: 'T', version: '1.0.0' },
      paths: {
        '/pets': {
          get: {
            summary: 'List pets',
            tags: ['API'],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
      [APIORA_ENDPOINTS_EXTENSION_KEY]: serializeEndpointsForExtension({
        apioraEndpointsVersion: 1,
        endpoints: [],
      }),
    });

    expect(parseEndpointsFromOpenApiYaml(yaml).endpoints).toEqual([]);
  });

  it('parses x-apiora-endpoints from yaml', () => {
    const endpoint = createEmptyEndpoint('Get item');
    endpoint.path = '/items/{id}';
    endpoint.method = 'GET';
    const yaml = dump({
      openapi: '3.0.3',
      info: { title: 'T', version: '1.0.0' },
      paths: {},
      [APIORA_ENDPOINTS_EXTENSION_KEY]: serializeEndpointsForExtension({
        apioraEndpointsVersion: 1,
        endpoints: [endpoint],
      }),
    });
    const doc = parseEndpointsFromOpenApiYaml(yaml);
    expect(doc.endpoints).toHaveLength(1);
    expect(doc.endpoints[0]?.path).toBe('/items/{id}');
  });

  it('builds OpenAPI paths from endpoint forms', () => {
    const endpoint = createEmptyEndpoint('Create user');
    endpoint.method = 'POST';
    endpoint.path = '/users';
    endpoint.action = 'Create user';
    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm());
    expect(paths['/users']).toBeTruthy();
    const post = (paths['/users'] as Record<string, unknown>)['post'] as Record<string, unknown>;
    expect(post['summary']).toBe('Create user');
    expect(post['tags']).toBeUndefined();
  });

  it('writes operation tags from the endpoint tag', () => {
    const endpoint = createEmptyEndpoint('List orders');
    endpoint.path = '/orders';
    endpoint.tag = 'Orders';
    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm());
    const get = (paths['/orders'] as Record<string, unknown>)['get'] as Record<string, unknown>;
    expect(get['tags']).toEqual(['Orders']);
    expect(Object.keys(get)[0]).toBe('tags');
    expect(get['deprecated']).toBeUndefined();
  });

  it('writes deprecated only when the endpoint is deprecated', () => {
    const endpoint = createEmptyEndpoint('List orders');
    endpoint.path = '/orders';
    endpoint.deprecated = true;
    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm());
    const get = (paths['/orders'] as Record<string, unknown>)['get'] as Record<string, unknown>;
    expect(get['deprecated']).toBe(true);
  });

  it('builds document tags from endpoint tags', () => {
    const orders = createEmptyEndpoint('List orders');
    orders.tag = 'Orders';
    const users = createEmptyEndpoint('List users');
    users.tag = 'Users';
    expect(
      documentTagsFromEndpoints([orders, users], [{ name: 'Orders', description: 'Shop' }]),
    ).toEqual([{ name: 'Orders', description: 'Shop' }, { name: 'Users' }]);
    expect(documentTagsFromEndpoints([createEmptyEndpoint('Ping')])).toBeUndefined();
  });

  it('does not stack previous endpoint tag names into document tags', () => {
    const orders = createEmptyEndpoint('List orders');
    orders.tag = 'okioiririririri';
    expect(
      documentTagsFromEndpoints(
        [orders],
        [{ name: 'global' }, { name: 'ok' }, { name: 'okioirir' }, { name: 'orders' }],
        'global',
      ),
    ).toEqual([{ name: 'global' }, { name: 'okioiririririri' }]);
  });

  it('preserves an Info-only document tag when rebuilding from endpoints', () => {
    const orders = createEmptyEndpoint('List orders');
    orders.tag = 'Orders';
    expect(
      documentTagsFromEndpoints(
        [orders],
        [{ name: 'platform' }, { name: 'Orders', description: 'Shop' }],
        'platform',
      ),
    ).toEqual([{ name: 'platform' }, { name: 'Orders', description: 'Shop' }]);
  });

  it('includes modeling request body field constraints in paths', () => {
    const endpoint = createEmptyEndpoint('Create item');
    endpoint.method = 'POST';
    endpoint.path = '/items';

    const requestBodySchemas = createEmptyModelingEndpointSchemasDoc();
    const key = endpointKeyFromParts(endpoint.method, endpoint.path);
    requestBodySchemas.schemas[key] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      type: 'object',
      fields: [
        normalizeModelingField({
          ...createEmptyModelingField(),
          name: 'createdAt',
          type: 'string',
          description: 'Creation date',
          format: 'date',
          readOnly: true,
          fieldDefault: '2024-01-01',
          example: '2024-06-15',
          enumText: 'draft',
          minLength: '3',
          maxLength: '10',
          pattern: '^draft',
        }),
      ],
    };

    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm(), {
      requestBodySchemas,
    });

    const post = (paths['/items'] as Record<string, unknown>)['post'] as Record<string, unknown>;
    const requestBody = post['requestBody'] as Record<string, unknown>;
    const content = requestBody['content'] as Record<string, unknown>;
    const schema = (content['application/json'] as Record<string, unknown>)['schema'] as Record<
      string,
      unknown
    >;
    const properties = schema['properties'] as Record<string, unknown>;
    const field = properties['createdAt'] as Record<string, unknown>;

    expect(field).toMatchObject({
      type: 'string',
      description: 'Creation date',
      format: 'date',
      readOnly: true,
      default: '2024-01-01',
      example: '2024-06-15',
      enum: ['draft'],
      minLength: 3,
      maxLength: 10,
      pattern: '^draft',
    });
  });

  it('does not inject default HTTP responses', () => {
    const endpoint = createEmptyEndpoint('Ping');
    endpoint.path = '/ping';
    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm());
    const get = (paths['/ping'] as Record<string, unknown>)['get'] as Record<string, unknown>;
    expect(get['responses']).toEqual({});
  });

  it('uses the selected success HTTP code for modeling responses', () => {
    const endpoint = setEndpointSuccessHttpCode(createEmptyEndpoint('List orders'), '204');
    endpoint.path = '/orders';
    expect(resolveEndpointSuccessHttpCode(endpoint)).toBe('204');

    const responseSchemas = createEmptyModelingEndpointSchemasDoc();
    const key = endpointKeyFromParts(endpoint.method, endpoint.path);
    responseSchemas.schemas[key] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      type: 'object',
      fields: [
        normalizeModelingField({
          ...createEmptyModelingField(),
          name: 'id',
          type: 'string',
        }),
      ],
    };

    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm(), {
      responseSchemas,
    });
    const get = (paths['/orders'] as Record<string, unknown>)['get'] as Record<string, unknown>;
    const responses = get['responses'] as Record<string, unknown>;
    expect(Object.keys(responses).sort()).toEqual(['204']);
    expect((responses['204'] as Record<string, unknown>)['description']).toBe('No Content');
  });

  it('keeps a 4xx output code as the modeled response', () => {
    const endpoint = setEndpointSuccessHttpCode(createEmptyEndpoint('Get order'), '404');
    endpoint.path = '/orders/{id}';
    expect(resolveEndpointSuccessHttpCode(endpoint)).toBe('404');

    const responseSchemas = createEmptyModelingEndpointSchemasDoc();
    const key = endpointKeyFromParts(endpoint.method, endpoint.path);
    responseSchemas.schemas[key] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      type: 'object',
      fields: [
        normalizeModelingField({
          ...createEmptyModelingField(),
          name: 'message',
          type: 'string',
        }),
      ],
    };

    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm(), {
      responseSchemas,
    });
    const get = (paths['/orders/{id}'] as Record<string, unknown>)['get'] as Record<
      string,
      unknown
    >;
    const responses = get['responses'] as Record<string, unknown>;
    expect(Object.keys(responses).sort()).toEqual(['404']);
    expect((responses['404'] as Record<string, unknown>)['description']).toBe('Not Found');
  });

  it('defaults POST modeling responses to 201 Created', () => {
    const endpoint = createEmptyEndpoint('Create order');
    endpoint.method = 'POST';
    endpoint.path = '/orders';

    const responseSchemas = createEmptyModelingEndpointSchemasDoc();
    const key = endpointKeyFromParts(endpoint.method, endpoint.path);
    responseSchemas.schemas[key] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      type: 'object',
      fields: [
        normalizeModelingField({
          ...createEmptyModelingField(),
          name: 'id',
          type: 'string',
        }),
      ],
    };

    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm(), {
      responseSchemas,
    });
    const post = (paths['/orders'] as Record<string, unknown>)['post'] as Record<string, unknown>;
    const responses = post['responses'] as Record<string, unknown>;
    expect(Object.keys(responses).sort()).toEqual(['201']);
    expect((responses['201'] as Record<string, unknown>)['description']).toBe('Created');
  });

  it('keeps error HTTP codes as a list', () => {
    const empty = createEmptyEndpoint('List orders');
    expect(listEndpointErrorHttpRows(empty).map((row) => row.code)).toEqual(['400']);

    const added = addEndpointErrorHttpRow(empty);
    expect(added.errors.http.map((row) => row.code)).toEqual(['400', '401']);

    const updated = updateEndpointErrorHttpRow(added, 1, '404');
    expect(updated.errors.http.map((row) => row.code)).toEqual(['400', '404']);

    const removed = removeEndpointErrorHttpRow(updated, 0);
    expect(removed.errors.http.map((row) => row.code)).toEqual(['404']);
    expect(removeEndpointErrorHttpRow(removed, 0)).toBe(removed);

    removed.path = '/orders';
    const responseSchemas = createEmptyModelingEndpointSchemasDoc();
    responseSchemas.schemas[endpointKeyFromParts(removed.method, removed.path)] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      type: 'object',
      fields: [
        normalizeModelingField({
          ...createEmptyModelingField(),
          name: 'id',
          type: 'string',
        }),
      ],
    };
    const withSecond = addEndpointErrorHttpRow(removed);
    const paths = buildPathsFromEndpoints([withSecond], createEmptySecurityForm(), {
      responseSchemas,
    });
    const get = (paths['/orders'] as Record<string, unknown>)['get'] as Record<string, unknown>;
    const responses = get['responses'] as Record<string, unknown>;
    expect(Object.keys(responses).sort()).toEqual(['200', '400', '404']);
  });

  it('updates error model schemaRef per HTTP row only', () => {
    const endpoint = createEmptyEndpoint('List orders');
    endpoint.errors.schemaRef = '#/components/schemas/Order';
    endpoint.errors.http = [
      { code: '400', meaning: 'Bad Request', schemaRef: '' },
      { code: '401', meaning: 'Unauthorized', schemaRef: '' },
      { code: '403', meaning: 'Forbidden', schemaRef: '' },
    ];

    for (const row of listEndpointErrorHttpRows(endpoint)) {
      expect(resolveEndpointErrorRowSchemaRef(endpoint, row)).toBe('#/components/schemas/Order');
    }

    const updated = updateEndpointErrorHttpRowSchemaRef(
      endpoint,
      1,
      '#/components/schemas/Problem',
    );

    expect(updated.errors.http.map((row) => row.schemaRef)).toEqual([
      '#/components/schemas/Order',
      '#/components/schemas/Problem',
      '#/components/schemas/Order',
    ]);
    expect(resolveEndpointErrorRowSchemaRef(updated, updated.errors.http[0]!)).toBe(
      '#/components/schemas/Order',
    );
    expect(resolveEndpointErrorRowSchemaRef(updated, updated.errors.http[1]!)).toBe(
      '#/components/schemas/Problem',
    );
  });

  it('drops removed error codes from built OpenAPI responses', () => {
    const yaml = dump({
      openapi: '3.0.3',
      info: { title: 'Orders', version: '1.0.0' },
      paths: {
        '/orders': {
          get: {
            summary: 'List orders',
            responses: {
              '200': { description: 'OK' },
              '400': { description: 'Bad Request' },
              '401': { description: 'Unauthorized' },
              '404': { description: 'Not Found' },
            },
          },
        },
      },
    });
    const imported = parseEndpointsFromOpenApiYaml(yaml).endpoints[0]!;
    expect(imported.errors.http.map((row) => row.code)).toEqual(['400', '401', '404']);

    const without404 = removeEndpointErrorHttpRow(imported, 2);
    expect(without404.errors.http.map((row) => row.code)).toEqual(['400', '401']);

    const paths = buildPathsFromEndpoints([without404], createEmptySecurityForm());
    const get = (paths['/orders'] as Record<string, unknown>)['get'] as Record<string, unknown>;
    expect(Object.keys(get['responses'] as Record<string, unknown>).sort()).toEqual([
      '200',
      '400',
      '401',
    ]);
  });

  it('writes the selected error HTTP code next to the modeled success response', () => {
    const endpoint = setEndpointErrorHttpCode(createEmptyEndpoint('List orders'), '500');
    endpoint.path = '/orders';
    expect(resolveEndpointErrorHttpCode(endpoint)).toBe('500');

    const responseSchemas = createEmptyModelingEndpointSchemasDoc();
    const key = endpointKeyFromParts(endpoint.method, endpoint.path);
    responseSchemas.schemas[key] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      type: 'object',
      fields: [
        normalizeModelingField({
          ...createEmptyModelingField(),
          name: 'id',
          type: 'string',
        }),
      ],
    };

    const paths = buildPathsFromEndpoints([endpoint], createEmptySecurityForm(), {
      responseSchemas,
    });
    const get = (paths['/orders'] as Record<string, unknown>)['get'] as Record<string, unknown>;
    const responses = get['responses'] as Record<string, unknown>;
    expect(Object.keys(responses).sort()).toEqual(['200', '500']);
    expect((responses['500'] as Record<string, unknown>)['description']).toBe(
      'Internal Server Error',
    );
    // Success modeling schema must not leak onto error responses.
    expect((responses['500'] as Record<string, unknown>)['content']).toBeUndefined();
  });

  it('maps imported error $ref onto errors.schemaRef for every operation', () => {
    const yaml = dump({
      openapi: '3.0.3',
      info: { title: 'Orders', version: '1.0.0' },
      paths: {
        '/orders': {
          get: {
            summary: 'List orders',
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/Order' },
                    },
                  },
                },
              },
              '400': {
                description: 'Bad Request',
                content: {
                  'application/problem+json': {
                    schema: { $ref: '#/components/schemas/Problem' },
                  },
                },
              },
              '500': {
                description: 'Internal Server Error',
                content: {
                  'application/problem+json': {
                    schema: { $ref: '#/components/schemas/Problem' },
                  },
                },
              },
            },
          },
          post: {
            summary: 'Create order',
            responses: {
              '201': {
                description: 'Created',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/Order' },
                  },
                },
              },
              '400': {
                description: 'Bad Request',
                content: {
                  'application/problem+json': {
                    schema: { $ref: '#/components/schemas/Problem' },
                  },
                },
              },
              '409': {
                description: 'Conflict',
                content: {
                  'application/problem+json': {
                    schema: { $ref: '#/components/schemas/Problem' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Order: { type: 'object', properties: { id: { type: 'string' } } },
          Problem: {
            type: 'object',
            properties: {
              type: { type: 'string' },
              title: { type: 'string' },
              status: { type: 'integer' },
            },
          },
        },
      },
    });

    const doc = parseEndpointsFromOpenApiYaml(yaml);
    const list = doc.endpoints.find((endpoint) => endpoint.method === 'GET');
    const create = doc.endpoints.find((endpoint) => endpoint.method === 'POST');
    expect(list?.errors.schemaRef).toBe('#/components/schemas/Problem');
    expect(create?.errors.schemaRef).toBe('#/components/schemas/Problem');

    const responseSchemas = createEmptyModelingEndpointSchemasDoc();
    responseSchemas.schemas[endpointKeyFromParts('GET', '/orders')] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'inline',
      type: 'array',
      fields: [],
    };
    responseSchemas.schemas[endpointKeyFromParts('POST', '/orders')] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: 'ref',
      schemaRef: '#/components/schemas/Order',
    };

    const paths = buildPathsFromEndpoints(doc.endpoints, createEmptySecurityForm(), {
      responseSchemas,
    });
    const get = (paths['/orders'] as Record<string, unknown>)['get'] as Record<string, unknown>;
    const post = (paths['/orders'] as Record<string, unknown>)['post'] as Record<string, unknown>;
    const get400 = (get['responses'] as Record<string, unknown>)['400'] as Record<string, unknown>;
    const post400 = (post['responses'] as Record<string, unknown>)['400'] as Record<
      string,
      unknown
    >;
    const getContent = get400['content'] as Record<string, unknown>;
    const postContent = post400['content'] as Record<string, unknown>;
    expect(Object.keys(getContent)).toEqual(['application/problem+json']);
    expect(
      (
        (getContent['application/problem+json'] as Record<string, unknown>)['schema'] as Record<
          string,
          unknown
        >
      )['$ref'],
    ).toBe('#/components/schemas/Problem');
    expect(Object.keys(postContent)).toEqual(['application/problem+json']);
    expect(
      (
        (postContent['application/problem+json'] as Record<string, unknown>)['schema'] as Record<
          string,
          unknown
        >
      )['$ref'],
    ).toBe('#/components/schemas/Problem');
  });

  it('migrates from path rows when extension is absent', () => {
    const yaml = dump({
      openapi: '3.0.3',
      info: { title: 'T', version: '1.0.0' },
      paths: {
        '/pets': {
          get: {
            summary: 'List pets',
            tags: ['API'],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    });
    const doc = parseEndpointsFromOpenApiYaml(yaml);
    expect(doc.endpoints).toHaveLength(1);
    expect(doc.endpoints[0]?.method).toBe('GET');
    expect(doc.endpoints[0]?.path).toBe('/pets');
    expect(doc.endpoints[0]?.tag).toBe('API');
  });

  it('hydrates every 4xx/5xx response into the Errors list on import', () => {
    const yaml = dump({
      openapi: '3.0.3',
      info: { title: 'Orders', version: '1.0.0' },
      paths: {
        '/orders': {
          get: {
            summary: 'List orders',
            tags: ['orders'],
            responses: {
              '200': { description: 'OK' },
              '400': {
                description: 'Bad Request',
                content: {
                  'application/problem+json': {
                    schema: { $ref: '#/components/schemas/Problem' },
                  },
                },
              },
              '401': { description: 'Unauthorized' },
              '404': { description: 'Order not found' },
              '500': { description: 'Internal Server Error' },
            },
          },
          post: {
            summary: 'Create order',
            tags: ['orders'],
            responses: {
              '201': { description: 'Created' },
              '400': { description: 'Bad Request' },
              '409': { description: 'Conflict' },
              '422': { description: 'Unprocessable Entity' },
            },
          },
        },
      },
      components: {
        schemas: {
          Problem: {
            type: 'object',
            properties: {
              type: { type: 'string' },
              title: { type: 'string' },
              status: { type: 'integer' },
            },
          },
        },
      },
    });

    const doc = parseEndpointsFromOpenApiYaml(yaml);
    expect(doc.endpoints).toHaveLength(2);

    const list = doc.endpoints.find((endpoint) => endpoint.method === 'GET');
    expect(list?.errors.http.map((row) => row.code)).toEqual(['400', '401', '404', '500']);
    expect(list?.errors.http.map((row) => row.meaning)).toEqual([
      'Bad Request',
      'Unauthorized',
      'Order not found',
      'Internal Server Error',
    ]);
    expect(list?.errors.schemaRef).toBe('#/components/schemas/Problem');
    expect(listEndpointErrorHttpRows(list!).map((row) => row.code)).toEqual([
      '400',
      '401',
      '404',
      '500',
    ]);

    const create = doc.endpoints.find((endpoint) => endpoint.method === 'POST');
    expect(create?.errors.http.map((row) => row.code)).toEqual(['400', '409', '422']);
  });

  it('hydrates endpoint tags from OpenAPI operations when the extension omits them', () => {
    const endpoint = createEmptyEndpoint('List pets');
    endpoint.path = '/pets';
    endpoint.method = 'GET';
    const yaml = dump({
      openapi: '3.0.3',
      info: { title: 'T', version: '1.0.0' },
      paths: {
        '/pets': {
          get: {
            summary: 'List pets',
            tags: ['Pets'],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
      [APIORA_ENDPOINTS_EXTENSION_KEY]: serializeEndpointsForExtension({
        apioraEndpointsVersion: 1,
        endpoints: [endpoint],
      }),
    });

    expect(parseEndpointsFromOpenApiYaml(yaml).endpoints[0]?.tag).toBe('Pets');
  });

  it('does not seed endpoints from Needs goals', () => {
    const yaml = dump({
      openapi: '3.0.3',
      info: { title: 'T', version: '1.0.0' },
      paths: {},
      'x-apiora-needs': {
        apioraNeedsVersion: 1,
        whos: '',
        whosUsers: false,
        whosApplications: false,
        whats: [
          {
            what: 'Core',
            rows: [{ how: '', inputs: '', outputs: '', goal: 'Draft goal' }],
          },
        ],
      },
    });

    expect(parseEndpointsFromOpenApiYaml(yaml).endpoints).toEqual([]);
  });

  it('maps path rows to endpoints', () => {
    const rows = endpointsFromPathRows([
      { action: 'Ping', method: 'GET', path: '/ping', tag: 'Health' },
    ]);
    expect(rows[0]?.path).toBe('/ping');
    expect(rows[0]?.tag).toBe('Health');
    expect(rows[0]?.params.path).toEqual([]);
  });

  it('fills path params from the path template', () => {
    const rows = endpointsFromPathRows([
      { action: 'Get user', method: 'GET', path: '/users/{userId}', tag: '' },
    ]);
    expect(rows[0]?.params.path).toEqual([
      {
        name: 'userId',
        type: 'string',
        required: true,
        description: '',
      },
    ]);
  });

  it('drops path params when the template no longer has them', () => {
    const existing = createEmptyEndpoint('Get user');
    existing.method = 'GET';
    existing.path = '/users/{userId}';
    existing.params.path = [
      {
        name: 'userId',
        type: 'string',
        required: true,
        description: '',
      },
    ];

    const reconciled = reconcileEndpointsWithPathRows(
      [existing],
      [{ action: 'Get user', method: 'GET', path: '/users', tag: '' }],
    );

    expect(reconciled).toHaveLength(1);
    expect(reconciled[0]?.id).toBe(existing.id);
    expect(reconciled[0]?.path).toBe('/users');
    expect(reconciled[0]?.params.path).toEqual([]);
  });

  it('skips path rows without a concrete path', () => {
    expect(
      endpointsFromPathRows([
        { action: 'Draft goal', method: 'GET', path: '', tag: '' },
        { action: 'List users', method: 'GET', path: '/users', tag: '' },
      ]),
    ).toEqual([
      expect.objectContaining({
        action: 'List users',
        method: 'GET',
        path: '/users',
      }),
    ]);
  });

  it('falls back to OpenAPI paths when endpoints extension is empty', () => {
    const routes = listModelingExplorerRoutes(
      { apioraEndpointsVersion: 1, endpoints: [] },
      {
        '/users': {
          get: {
            summary: 'List users',
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    );

    expect(routes).toEqual([{ method: 'GET', path: '/users', action: 'List users' }]);
  });
});
