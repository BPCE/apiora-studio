import { describe, expect, it } from 'vitest';

import { orderOpenApiDocumentKeys, prepareOpenApiDocumentForDump } from './openapi-key-order';

describe('orderOpenApiDocumentKeys', () => {
  it('places document tags after servers and before paths', () => {
    const ordered = orderOpenApiDocumentKeys({
      openapi: '3.0.3',
      info: { title: 'test', version: '1.0.0' },
      paths: {
        '/users/{userId}': {
          get: {
            summary: 'List orders',
            tags: ['testTag'],
          },
        },
      },
      servers: [{ url: 'https://api.example.com/v1' }],
      components: { schemas: {} },
      tags: [{ name: 'testTag' }],
    });

    expect(Object.keys(ordered)).toEqual([
      'openapi',
      'info',
      'servers',
      'tags',
      'paths',
      'components',
    ]);
  });

  it('places operation tags before summary', () => {
    const ordered = orderOpenApiDocumentKeys({
      openapi: '3.0.3',
      info: { title: 'test', version: '1.0.0' },
      paths: {
        '/users/{userId}': {
          get: {
            summary: 'List orders',
            responses: { '200': { description: 'Success' } },
            'x-error-style': 'rfc7807',
            tags: ['testTag'],
          },
        },
      },
    });

    const get = (ordered['paths'] as Record<string, Record<string, Record<string, unknown>>>)[
      '/users/{userId}'
    ]!['get']!;
    expect(Object.keys(get).slice(0, 2)).toEqual(['tags', 'summary']);
  });

  it('drops empty schemas and deprecated: false from dumped documents', () => {
    const prepared = prepareOpenApiDocumentForDump({
      openapi: '3.0.3',
      info: { title: 'test', version: '1.0.0' },
      paths: {
        '/users/{userId}': {
          get: {
            tags: ['testTag'],
            summary: 'List orders',
            deprecated: false,
            responses: { '200': { description: 'Success' } },
          },
        },
      },
      components: { schemas: {} },
    });

    expect(prepared['components']).toBeUndefined();
    const get = (prepared['paths'] as Record<string, Record<string, Record<string, unknown>>>)[
      '/users/{userId}'
    ]!['get']!;
    expect(get['deprecated']).toBeUndefined();
  });

  it('keeps deprecated: true and non-empty schemas', () => {
    const prepared = prepareOpenApiDocumentForDump({
      openapi: '3.0.3',
      info: { title: 'test', version: '1.0.0' },
      paths: {
        '/users': {
          get: {
            summary: 'List users',
            deprecated: true,
          },
        },
      },
      components: {
        schemas: {
          User: { type: 'object' },
        },
      },
    });

    expect(prepared['components']).toEqual({ schemas: { User: { type: 'object' } } });
    const get = (prepared['paths'] as Record<string, Record<string, Record<string, unknown>>>)[
      '/users'
    ]!['get']!;
    expect(get['deprecated']).toBe(true);
  });

  it('drops empty swagger 2 definitions and securityDefinitions', () => {
    const prepared = prepareOpenApiDocumentForDump({
      swagger: '2.0',
      info: { title: 'test', version: '1.0.0' },
      paths: {},
      definitions: {},
      securityDefinitions: {},
    });

    expect(prepared['definitions']).toBeUndefined();
    expect(prepared['securityDefinitions']).toBeUndefined();
    expect(prepared['swagger']).toBe('2.0');
  });
});

it('does not prune schema annotations or business payloads named deprecated', () => {
  const schemas = {
    Envelope: {
      type: 'object',
      deprecated: false,
      properties: { deprecated: { type: 'boolean' } },
      example: { deprecated: false },
      default: { deprecated: false },
      'x-owner': { deprecated: false },
    },
  };
  const result = prepareOpenApiDocumentForDump({
    openapi: '3.1.0',
    paths: {},
    components: { schemas },
  });
  expect(result['components']).toEqual({ schemas });
});
