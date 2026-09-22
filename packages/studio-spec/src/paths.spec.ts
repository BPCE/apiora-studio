import { describe, expect, it } from 'vitest';

import { buildOpenApiSpecYaml, createEmptyOpenApiInfoForm } from './info';
import {
  buildOpenApiPathsFromRows,
  createEmptyPathRow,
  ensureOpenApiPathParametersFromTemplates,
  extractPathTemplateParamNames,
  normalizeOpenApiPath,
  type OpenApiPathRowForm,
  parsePathsFromOpenApiPathsObject,
  parsePathsFromOpenApiYaml,
  resolvePathRowsFromOpenApiPaths,
  resolvePathRowsFromOpenApiYaml,
} from './paths';
import { createEmptyOpenApiNeedsForm } from './needs';

function samplePathRows(count: number): OpenApiPathRowForm[] {
  const shared: OpenApiPathRowForm[] = [
    { action: 'Update an existing pet', method: 'POST', path: '/users/{userId}', tag: '' },
    { action: 'GET /users/{userId}', method: 'GET', path: '/users/{userId}', tag: '' },
    { action: 'Replace user', method: 'PUT', path: '/users/{userId}', tag: '' },
  ];
  const rows = shared.slice(0, Math.min(count, shared.length));
  for (let i = rows.length; i < count; i += 1) {
    rows.push({
      action: `List items ${i}`,
      method: 'GET',
      path: `/items/${i}`,
      tag: '',
    });
  }
  return rows;
}

function pathRowKeys(rows: OpenApiPathRowForm[]): string[] {
  return rows.map((row) => `${row.method.toUpperCase()} ${row.path}`);
}

describe('openapi-spec-paths.util', () => {
  it('returns one empty row when paths are missing', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`;

    expect(parsePathsFromOpenApiYaml(yaml)).toEqual([createEmptyPathRow()]);
  });

  it('resolves path rows from a parsed paths object without yaml', () => {
    const rows = resolvePathRowsFromOpenApiPaths(
      {
        '/users': {
          get: { summary: 'List users', responses: { '200': { description: 'OK' } } },
        },
      },
      null,
    );

    expect(rows).toEqual([{ path: '/users', method: 'GET', action: 'List users', tag: '' }]);
  });

  it('builds paths object for OpenAPI document', () => {
    const paths = buildOpenApiPathsFromRows([
      { action: 'Get item', method: 'GET', path: '/items/{id}', tag: 'Items' },
    ]);

    expect(paths['/items/{id}']).toMatchObject({
      get: {
        summary: 'Get item',
      },
    });
    expect((paths['/items/{id}'] as { get: Record<string, unknown> }).get['tags']).toBeUndefined();
  });

  it('normalizeOpenApiPath prefixes a slash unless already present or empty', () => {
    expect(normalizeOpenApiPath('orders')).toBe('/orders');
    expect(normalizeOpenApiPath('/orders')).toBe('/orders');
    expect(normalizeOpenApiPath('  tete  ')).toBe('/tete');
    expect(normalizeOpenApiPath('')).toBe('');
    expect(normalizeOpenApiPath('   ')).toBe('');
  });

  it('prefixes a leading slash on path keys that omit it', () => {
    const paths = buildOpenApiPathsFromRows([
      { action: 'List orders', method: 'GET', path: 'orders', tag: '' },
      { action: 'Get order', method: 'GET', path: '/orders/{id}', tag: '' },
      { action: 'Skip empty', method: 'GET', path: '  ', tag: '' },
    ]);

    expect(Object.keys(paths).sort()).toEqual(['/orders', '/orders/{id}']);
    expect(paths['orders']).toBeUndefined();
  });

  it('normalizes parsed path keys that omit a leading slash', () => {
    const rows = parsePathsFromOpenApiPathsObject({
      tete: {
        get: { summary: 'tete', responses: { '200': { description: 'OK' } } },
      },
    });

    expect(rows).toEqual([{ path: '/tete', method: 'GET', action: 'tete', tag: '' }]);
  });

  it('extracts unique path template param names in order', () => {
    expect(extractPathTemplateParamNames('/users/{userId}/orders/{orderId}')).toEqual([
      'userId',
      'orderId',
    ]);
    expect(extractPathTemplateParamNames('/users/{userId}/{userId}')).toEqual(['userId']);
    expect(extractPathTemplateParamNames('/users')).toEqual([]);
  });

  it('adds missing OpenAPI path parameters from the template', () => {
    const paths = ensureOpenApiPathParametersFromTemplates({
      '/users/{userId}': {
        get: {
          summary: 'Get user',
          responses: { '200': { description: 'Success' } },
        },
      },
    });

    expect((paths['/users/{userId}'] as { get: { parameters: unknown[] } }).get.parameters).toEqual(
      [
        {
          name: 'userId',
          in: 'path',
          required: true,
          schema: { type: 'string' },
        },
      ],
    );
  });

  it('does not duplicate existing path parameters', () => {
    const paths = ensureOpenApiPathParametersFromTemplates({
      '/users/{userId}': {
        get: {
          parameters: [
            {
              name: 'userId',
              in: 'path',
              required: true,
              schema: { type: 'integer' },
            },
          ],
          responses: { '200': { description: 'Success' } },
        },
      },
    });

    expect(
      (paths['/users/{userId}'] as { get: { parameters: unknown[] } }).get.parameters,
    ).toHaveLength(1);
    expect(
      (paths['/users/{userId}'] as { get: { parameters: Array<{ schema: unknown }> } }).get
        .parameters[0]?.schema,
    ).toEqual({ type: 'integer' });
  });

  it('removes path parameters that are no longer in the template', () => {
    const paths = ensureOpenApiPathParametersFromTemplates({
      '/users': {
        get: {
          parameters: [
            {
              name: 'userId',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
            {
              name: 'limit',
              in: 'query',
              schema: { type: 'integer' },
            },
          ],
          responses: { '200': { description: 'Success' } },
        },
      },
    });

    expect(
      (paths['/users'] as { get: { parameters: Array<{ name: string }> } }).get.parameters,
    ).toEqual([
      {
        name: 'limit',
        in: 'query',
        schema: { type: 'integer' },
      },
    ]);
  });

  it('preserves operation tags from previous paths', () => {
    const paths = buildOpenApiPathsFromRows(
      [{ action: 'Get item', method: 'GET', path: '/items/{id}', tag: '' }],
      {
        '/items/{id}': {
          get: {
            summary: 'Old',
            tags: ['Items'],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    );

    expect(paths['/items/{id}']).toMatchObject({
      get: {
        summary: 'Get item',
        tags: ['Items'],
      },
    });
  });

  it('omits operation tags when path row tag is empty', () => {
    const paths = buildOpenApiPathsFromRows([
      { action: 'Health', method: 'GET', path: '/health', tag: '' },
    ]);

    expect(paths['/health']).toMatchObject({
      get: {
        summary: 'Health',
      },
    });
    expect((paths['/health'] as { get: Record<string, unknown> }).get['tags']).toBeUndefined();
  });

  it('reads the first operation tag into path rows', () => {
    const rows = resolvePathRowsFromOpenApiPaths(
      {
        '/orders': {
          get: {
            summary: 'List orders',
            tags: ['Orders'],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
      null,
    );

    expect(rows).toEqual([
      { path: '/orders', method: 'GET', action: 'List orders', tag: 'Orders' },
    ]);
  });

  it('merges paths into exported yaml', () => {
    const yaml = buildOpenApiSpecYaml(
      { ...createEmptyOpenApiInfoForm(), title: 'API', version: '1.0.0' },
      '3.0.3',
      {
        paths: buildOpenApiPathsFromRows([
          { action: 'Health', method: 'GET', path: '/health', tag: '' },
        ]),
        components: { schemas: {} },
      },
    );

    expect(yaml).toContain('/health:');
    expect(yaml).toContain('summary: Health');
  });

  it('seeds path actions from Needs goals when OpenAPI paths are empty', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: Partners
  whats:
    - what: Share reports
      rows:
        - goal: Get validated risk analysis
        - goal: Publish monthly summary
`;

    const needs = createEmptyOpenApiNeedsForm();
    needs.whats = [
      {
        what: 'Share reports',
        rows: [
          { how: '', inputs: '', outputs: '', goal: 'Get validated risk analysis' },
          { how: '', inputs: '', outputs: '', goal: 'Publish monthly summary' },
        ],
      },
    ];

    expect(resolvePathRowsFromOpenApiYaml(yaml, needs)).toEqual([
      {
        action: 'Get validated risk analysis',
        method: 'GET',
        path: '',
        tag: '',
      },
      {
        action: 'Publish monthly summary',
        method: 'GET',
        path: '',
        tag: '',
      },
    ]);
  });

  it('keeps OpenAPI paths and appends unmet Needs goals as actions', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths:
  /users:
    get:
      summary: List users
      responses:
        '200':
          description: OK
`;

    const needs = createEmptyOpenApiNeedsForm();
    needs.whats[0]!.rows = [
      { how: '', inputs: '', outputs: '', goal: 'List users' },
      { how: '', inputs: '', outputs: '', goal: 'Create user' },
      { how: '', inputs: '', outputs: '', goal: 'Archive user' },
    ];

    expect(resolvePathRowsFromOpenApiYaml(yaml, needs)).toEqual([
      { path: '/users', method: 'GET', action: 'List users', tag: '' },
      { path: '', method: 'GET', action: 'Create user', tag: '' },
      { path: '', method: 'GET', action: 'Archive user', tag: '' },
    ]);
  });

  it('does not duplicate a Needs goal already used as a path action', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths:
  /reports:
    get:
      summary: List reports
      responses:
        '200':
          description: OK
`;

    const needs = createEmptyOpenApiNeedsForm();
    needs.whats[0]!.rows = [
      { how: '', inputs: '', outputs: '', goal: 'List reports' },
      { how: '', inputs: '', outputs: '', goal: 'Export report' },
    ];

    expect(resolvePathRowsFromOpenApiYaml(yaml, needs)).toEqual([
      { path: '/reports', method: 'GET', action: 'List reports', tag: '' },
      { path: '', method: 'GET', action: 'Export report', tag: '' },
    ]);
  });

  it.each([
    { count: 1, removeAt: [0] },
    { count: 2, removeAt: [0] },
    { count: 2, removeAt: [1] },
    { count: 2, removeAt: [0, 1] },
    { count: 3, removeAt: [1] },
    { count: 10, removeAt: [0, 4, 9] },
  ])(
    'drops only removed operations from a $count-row form (indexes $removeAt)',
    ({ count, removeAt }) => {
      const rows = samplePathRows(count);
      const remaining = rows.filter((_, index) => !removeAt.includes(index));
      const previous = buildOpenApiPathsFromRows(rows);
      const next = buildOpenApiPathsFromRows(remaining, previous);
      const parsed = parsePathsFromOpenApiPathsObject(next).filter((row) => row.path.length > 0);

      expect(pathRowKeys(parsed).sort()).toEqual(pathRowKeys(remaining).sort());
      for (const index of removeAt) {
        const dropped = rows[index]!;
        const item = next[dropped.path] as Record<string, unknown> | undefined;
        expect(item?.[dropped.method.toLowerCase()]).toBeUndefined();
      }
      for (const row of remaining) {
        expect(next[row.path]).toMatchObject({
          [row.method.toLowerCase()]: { summary: row.action },
        });
      }
    },
  );

  it('does not keep a sibling method on the same path after that row is removed', () => {
    const rows = samplePathRows(2);
    const remaining = rows.filter((_, index) => index !== 0);
    const next = buildOpenApiPathsFromRows(remaining, buildOpenApiPathsFromRows(rows));
    const item = next['/users/{userId}'] as Record<string, unknown>;

    expect(item['post']).toBeUndefined();
    expect(item['get']).toMatchObject({ summary: 'GET /users/{userId}' });
  });

  it('tolerates path rows missing tag when building OpenAPI paths', () => {
    const paths = buildOpenApiPathsFromRows([
      { action: 'List users', method: 'GET', path: '/users' } as OpenApiPathRowForm,
    ]);

    expect(paths['/users']).toMatchObject({
      get: {
        summary: 'List users',
      },
    });
    expect((paths['/users'] as { get: Record<string, unknown> }).get['tags']).toBeUndefined();
  });
});
