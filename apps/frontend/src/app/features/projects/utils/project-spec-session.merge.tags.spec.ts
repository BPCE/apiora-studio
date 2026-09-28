import { describe, expect, it } from 'vitest';
import { dump } from 'js-yaml';

import { mergeFormExportIntoLockedDocument } from './project-spec-session.merge';

describe('project-spec-session tag and error merge', () => {
  it('writes document tags after servers and before paths', () => {
    const locked = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users/{userId}:
    get:
      summary: List orders
      responses:
        '200':
          description: Success
      parameters:
        - name: userId
          in: path
          required: true
          schema:
            type: string
      deprecated: false
      x-error-style: rfc7807
      x-error-mapping: []
servers:
  - url: https://api.example.com/v1
    description: Production
components:
  schemas: {}
`;
    const withTag = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
servers:
  - url: https://api.example.com/v1
    description: Production
tags:
  - name: testTag
paths:
  /users/{userId}:
    get:
      tags:
        - testTag
      summary: List orders
      responses:
        '200':
          description: Success
      parameters:
        - name: userId
          in: path
          required: true
          schema:
            type: string
      deprecated: false
      x-error-style: rfc7807
      x-error-mapping: []
components:
  schemas: {}
`;
    const yaml = mergeFormExportIntoLockedDocument(locked, withTag, { pathsAuthority: true });

    const serversIdx = yaml.search(/^servers:/m);
    const tagsIdx = yaml.search(/^tags:/m);
    const pathsIdx = yaml.search(/^paths:/m);
    expect(serversIdx).toBeGreaterThan(-1);
    expect(tagsIdx).toBeGreaterThan(serversIdx);
    expect(pathsIdx).toBeGreaterThan(tagsIdx);
    expect(yaml).toContain('name: testTag');
    expect(yaml).toMatch(/get:\n(?:[ ]{2,}.*\n)*?[ ]{6}tags:\n[ ]{8}- testTag/);
    expect(yaml).not.toContain('deprecated: false');
    expect(yaml).not.toContain('schemas: {}');
  });

  it('clears deprecated when the endpoint form turns it off', () => {
    const locked = dump({
      openapi: '3.0.3',
      info: { title: 'test', version: '1.0.0' },
      paths: {
        '/orders': {
          get: {
            summary: 'List orders',
            deprecated: true,
            responses: { '200': { description: 'Success' } },
          },
        },
      },
    });
    const next = dump({
      openapi: '3.0.3',
      info: { title: 'test', version: '1.0.0' },
      paths: {
        '/orders': {
          get: {
            summary: 'List orders',
            responses: { '200': { description: 'Success' } },
            'x-error-style': 'rfc7807',
            'x-error-mapping': [],
          },
        },
      },
    });

    const merged = mergeFormExportIntoLockedDocument(locked, next, { pathsAuthority: true });
    expect(merged).not.toContain('deprecated:');
  });

  it('writes a global tag into a locked Swagger 2 document', () => {
    const locked = `swagger: "2.0"
info:
  title: Orders with lists
  version: 1.0.0
host: orders.example.com
basePath: /v1
schemes:
  - https
paths:
  /orders:
    get:
      summary: List orders
      operationId: listOrders
      responses:
        '200':
          description: Success
`;
    const next = `swagger: "2.0"
info:
  title: Orders with lists
  version: 1.0.0
host: orders.example.com
basePath: /v1
schemes:
  - https
tags:
  - name: orders
paths:
  /orders:
    get:
      summary: List orders
      operationId: listOrders
      responses:
        '200':
          description: Success
`;

    const merged = mergeFormExportIntoLockedDocument(locked, next);
    const tagsAt = merged.search(/^tags:/m);
    const pathsAt = merged.search(/^paths:/m);
    expect(tagsAt).toBeGreaterThan(-1);
    expect(pathsAt).toBeGreaterThan(tagsAt);
    expect(merged).toContain('name: orders');
    expect(merged).toContain('swagger:');
  });

  it('writes a per-route tag change into a locked Swagger 2 operation', () => {
    const locked = `swagger: "2.0"
info:
  title: Orders with lists
  version: 1.0.0
host: orders.example.com
basePath: /v1
schemes:
  - https
paths:
  /orders:
    get:
      tags:
        - orders
      summary: List orders
      operationId: listOrders
      responses:
        '200':
          description: Success
    post:
      tags:
        - orders
      summary: Create an order
      operationId: createOrder
      responses:
        '201':
          description: Created
`;
    const next = `openapi: 3.0.3
info:
  title: Orders with lists
  version: 1.0.0
servers:
  - url: https://orders.example.com/v1
tags:
  - name: ordersy
  - name: orders
paths:
  /orders:
    get:
      tags:
        - ordersy
      summary: List orders
      operationId: listOrders
      responses:
        '200':
          description: Success
      x-error-style: rfc7807
    post:
      tags:
        - orders
      summary: Create an order
      operationId: createOrder
      responses:
        '201':
          description: Created
      x-error-style: rfc7807
`;

    const merged = mergeFormExportIntoLockedDocument(locked, next, { pathsAuthority: true });
    expect(merged).toContain('swagger:');
    expect(merged).toMatch(/get:[\s\S]*tags:[\s\S]*- ordersy/);
    expect(merged).toMatch(/post:[\s\S]*tags:[\s\S]*- orders/);
    expect(merged).not.toMatch(/post:[\s\S]*- ordersy/);
  });

  it('clears stacked root tags when an endpoint tag is renamed', () => {
    const locked = `swagger: "2.0"
info:
  title: Orders with lists
  version: 1.0.0
tags:
  - name: global
  - name: ok
  - name: okioirir
  - name: orders
paths:
  /orders:
    get:
      tags:
        - okioirir
      summary: List orders
      responses:
        '200':
          description: Success
    post:
      tags:
        - orders
      summary: Create an order
      responses:
        '201':
          description: Created
`;
    const next = `openapi: 3.0.3
info:
  title: Orders with lists
  version: 1.0.0
tags:
  - name: global
  - name: okioiririririri
  - name: orders
paths:
  /orders:
    get:
      tags:
        - okioiririririri
      summary: List orders
      responses:
        '200':
          description: Success
      x-error-style: rfc7807
    post:
      tags:
        - orders
      summary: Create an order
      responses:
        '201':
          description: Created
      x-error-style: rfc7807
`;

    const merged = mergeFormExportIntoLockedDocument(locked, next, { pathsAuthority: true });
    expect(merged).toContain('name: global');
    expect(merged).toContain('name: okioiririririri');
    expect(merged).toContain('name: orders');
    expect(merged).not.toMatch(/name: ok\n/);
    expect(merged).not.toContain('name: okioirir\n');
  });

  it('clears a per-route tag from a locked Swagger 2 operation', () => {
    const locked = `swagger: "2.0"
info:
  title: Orders with lists
  version: 1.0.0
paths:
  /orders:
    get:
      tags:
        - orders
      summary: List orders
      operationId: listOrders
      responses:
        '200':
          description: Success
`;
    const next = `openapi: 3.0.3
info:
  title: Orders with lists
  version: 1.0.0
paths:
  /orders:
    get:
      summary: List orders
      operationId: listOrders
      responses:
        '200':
          description: Success
      x-error-style: rfc7807
`;

    const merged = mergeFormExportIntoLockedDocument(locked, next, { pathsAuthority: true });
    expect(merged).toContain('swagger:');
    expect(merged).toContain('summary: List orders');
    expect(merged).not.toMatch(/tags:\s*\n\s*- orders/);
  });

  it('writes endpoint error statuses into a locked operation', () => {
    const locked = dump({
      openapi: '3.0.3',
      info: { title: 'Orders with lists', version: '1.0.0' },
      paths: {
        '/': {
          post: {
            summary: 'Create an order',
            responses: { '200': { description: 'Success' } },
          },
        },
      },
    });
    const next = dump({
      openapi: '3.0.3',
      info: { title: 'Orders with lists', version: '1.0.0' },
      paths: {
        '/': {
          post: {
            summary: 'Create an order',
            responses: {
              '400': { description: 'Bad Request' },
              '401': { description: 'Unauthorized' },
            },
            'x-error-style': 'rfc7807',
            'x-error-mapping': [],
          },
        },
      },
    });

    const merged = mergeFormExportIntoLockedDocument(locked, next, { pathsAuthority: true });
    expect(merged).toContain("description: Success");
    expect(merged).toContain("description: Bad Request");
    expect(merged).toContain("description: Unauthorized");
  });

  it('drops locked error statuses removed in the Endpoints form', () => {
    const locked = dump({
      openapi: '3.0.3',
      info: { title: 'Orders with lists', version: '1.0.0' },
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
    const next = dump({
      openapi: '3.0.3',
      info: { title: 'Orders with lists', version: '1.0.0' },
      paths: {
        '/orders': {
          get: {
            summary: 'List orders',
            responses: {
              '200': { description: 'OK' },
              '400': { description: 'Bad Request' },
            },
            'x-error-style': 'rfc7807',
            'x-error-mapping': [],
          },
        },
      },
    });

    const merged = mergeFormExportIntoLockedDocument(locked, next, { pathsAuthority: true });
    expect(merged).toContain('Bad Request');
    expect(merged).not.toContain('Unauthorized');
    expect(merged).not.toContain('Not Found');
  });

});
