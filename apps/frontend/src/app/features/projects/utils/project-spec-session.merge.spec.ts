import { describe, expect, it } from 'vitest';
import { dump } from 'js-yaml';

import {
  buildOpenApiPathsFromRows,
  parsePathsFromOpenApiPathsObject,
  type OpenApiPathRowForm,
} from '@apiora/studio-spec';

import { applyFormExport, resolveSwaggerDoc } from './project-spec-session.engine';

function createSession() {
  return {
    entries: new Map<
      string,
      {
        doc: { openapi?: string; info: Record<string, unknown>; paths: Record<string, unknown> };
        exportYaml: string;
        persistedYaml: string;
        exportLocked: boolean;
        origin: 'form' | 'code' | 'server';
        lastServerOps?: number;
      }
    >(),
    get(projectId: string) {
      return this.entries.get(projectId) ?? null;
    },
    set(
      projectId: string,
      entry: {
        doc: { openapi?: string; info: Record<string, unknown>; paths: Record<string, unknown> };
        exportYaml: string;
        persistedYaml: string;
        exportLocked: boolean;
        origin: 'form' | 'code' | 'server';
        lastServerOps?: number;
      },
    ) {
      this.entries.set(projectId, entry);
    },
    clear() {
      this.entries.clear();
    },
  };
}

describe('project-spec-session owner-clear merge', () => {
  it('clears locked paths when Paths form export has empty paths', () => {
    const session = createSession();
    const locked = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users/{userId}:
    get:
      summary: GET /users/{userId}
      responses:
        '200':
          description: Success
`;
    applyFormExport(session as never, 'p1', locked, locked);
    const emptyPathsForm = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths: {}
`;
    applyFormExport(session as never, 'p1', emptyPathsForm, emptyPathsForm, {
      pathsAuthority: true,
    });
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).not.toContain('/users/{userId}');
    expect(next).toContain('title: test');
  });

  it('clears locked paths when Endpoints form export has empty paths', () => {
    const session = createSession();
    const locked = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /orders:
    post:
      summary: Create order
      responses:
        '200':
          description: Success
`;
    applyFormExport(session as never, 'p1', locked, locked);
    applyFormExport(
      session as never,
      'p1',
      `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths: {}
`,
      `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths: {}
`,
      { pathsAuthority: true },
    );
    expect(session.get('p1')?.exportYaml ?? '').not.toContain('/orders');
  });

  it('clears locked schemas when Modeling form export has empty schemas', () => {
    const session = createSession();
    const locked = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
components:
  schemas:
    User:
      type: object
`;
    applyFormExport(session as never, 'p1', locked, locked);
    const emptySchemas = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
components:
  schemas: {}
`;
    applyFormExport(session as never, 'p1', emptySchemas, emptySchemas, {
      schemasAuthority: true,
    });
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).not.toMatch(/^\s*User:/m);
    expect(next).toContain('/users');
  });

  it('keeps locked schemas when a non-Modeling form export has empty schemas', () => {
    const session = createSession();
    const locked = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
components:
  schemas:
    User:
      type: object
`;
    applyFormExport(session as never, 'p1', locked, locked);
    const emptySchemas = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
components:
  schemas: {}
`;
    applyFormExport(session as never, 'p1', emptySchemas, emptySchemas);
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).toMatch(/^\s*User:/m);
    expect(next).toContain('/users');
  });

  it('clears locked securitySchemes when Security form omits them', () => {
    const session = createSession();
    const locked = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
`;
    applyFormExport(session as never, 'p1', locked, locked);
    const withoutSchemes = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
components:
  schemas: {}
`;
    applyFormExport(session as never, 'p1', withoutSchemes, withoutSchemes, {
      schemesAuthority: true,
    });
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).not.toContain('bearerAuth');
    expect(next).toContain('/users');
  });
});

describe('project-spec-session swagger 2 owner-clear merge', () => {
  it('clears locked definitions when Modeling form omits them', () => {
    const session = createSession();
    const locked = `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
definitions:
  User:
    type: object
`;
    applyFormExport(session as never, 'p1', locked, locked);
    applyFormExport(
      session as never,
      'p1',
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
`,
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
`,
      { schemasAuthority: true },
    );
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).toContain('swagger:');
    expect(next).not.toMatch(/^openapi:/m);
    expect(next).not.toContain('User:');
    expect(next).not.toContain('definitions:');
    expect(next).not.toContain('components:');
    expect(next).toContain('/users');
  });

  it('keeps locked definitions when a non-Modeling swagger 2 form omits them', () => {
    const session = createSession();
    const locked = `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
definitions:
  User:
    type: object
`;
    applyFormExport(session as never, 'p1', locked, locked);
    applyFormExport(
      session as never,
      'p1',
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
`,
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
`,
    );
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).toMatch(/^\s*User:/m);
    expect(next).toContain('definitions:');
  });

  it('replaces swagger 2 definitions instead of resurrecting deleted models', () => {
    const session = createSession();
    const locked = `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths: {}
definitions:
  User:
    type: object
  Order:
    type: object
`;
    applyFormExport(session as never, 'p1', locked, locked);
    applyFormExport(
      session as never,
      'p1',
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths: {}
definitions:
  Order:
    type: object
`,
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths: {}
definitions:
  Order:
    type: object
`,
      { schemasAuthority: true },
    );
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).toContain('Order:');
    expect(next).not.toMatch(/^\s*User:/m);
  });

  it('clears locked securityDefinitions when Security form omits them', () => {
    const session = createSession();
    const locked = `swagger: "2.0"
info:
  title: test
  version: 1.0.0
host: api.example.com
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
securityDefinitions:
  apiKey:
    type: apiKey
    name: X-API-Key
    in: header
`;
    applyFormExport(session as never, 'p1', locked, locked);
    applyFormExport(
      session as never,
      'p1',
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
host: api.example.com
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
`,
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
host: api.example.com
paths:
  /users:
    get:
      summary: GET /users
      responses:
        '200':
          description: Success
`,
      { schemesAuthority: true },
    );
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).toContain('swagger:');
    expect(next).not.toContain('apiKey:');
    expect(next).not.toContain('securityDefinitions:');
    expect(next).toContain('host: api.example.com');
    expect(next).toContain('/users');
  });

  it('clears locked swagger 2 paths when Paths form export has empty paths', () => {
    const session = createSession();
    const locked = `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths:
  /users/{userId}:
    get:
      summary: GET /users/{userId}
      responses:
        '200':
          description: Success
`;
    applyFormExport(session as never, 'p1', locked, locked);
    applyFormExport(
      session as never,
      'p1',
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths: {}
`,
      `swagger: "2.0"
info:
  title: test
  version: 1.0.0
paths: {}
`,
      { pathsAuthority: true },
    );
    const next = session.get('p1')?.exportYaml ?? '';
    expect(next).toContain('swagger:');
    expect(next).not.toContain('/users/{userId}');
  });
});

describe('project-spec-session path row deletes stay aligned with swagger', () => {
  it.each([
    { count: 1, removeAt: [0] },
    { count: 2, removeAt: [0] },
    { count: 2, removeAt: [1] },
    { count: 2, removeAt: [0, 1] },
    { count: 3, removeAt: [1] },
    { count: 10, removeAt: [0, 4, 9] },
  ])(
    'keeps form rows and swagger ops in sync after deleting indexes $removeAt of $count',
    ({ count, removeAt }) => {
      const rows = samplePathRows(count);
      const remaining = rows.filter((_, index) => !removeAt.includes(index));
      const session = createSession();
      const locked = yamlFromPathRows(rows, { withOperationIds: true });
      applyFormExport(session as never, 'p1', locked, locked);
      const formYaml = yamlFromPathRows(remaining);
      applyFormExport(session as never, 'p1', formYaml, formYaml, {
        pathsAuthority: true,
      });

      const swagger = resolveSwaggerDoc(session as never, 'p1', {
        buildFromForm: () =>
          ({
            openapi: '3.0.3',
            info: { title: 'stubby', version: '0.0.0' },
            paths: { '/should-not-appear': { get: { summary: 'nope' } } },
          }) as never,
      });
      const swaggerKeys = operationKeysFromPaths(swagger.paths);
      expect(swaggerKeys).toEqual(pathRowKeys(remaining).sort());

      const rehydrated = parsePathsFromOpenApiPathsObject(swagger.paths).filter(
        (row) => row.path.length > 0,
      );
      expect(pathRowKeys(rehydrated).sort()).toEqual(pathRowKeys(remaining).sort());

      for (const index of removeAt) {
        const dropped = rows[index]!;
        const item = swagger.paths[dropped.path] as Record<string, unknown> | undefined;
        expect(item?.[dropped.method.toLowerCase()]).toBeUndefined();
      }

      const kept = remaining[0];
      if (!kept) {
        expect(swaggerKeys).toEqual([]);
        return;
      }

      const keptOp = (swagger.paths[kept.path] as Record<string, unknown> | undefined)?.[
        kept.method.toLowerCase()
      ] as Record<string, unknown> | undefined;
      expect(keptOp?.['operationId']).toBe(operationIdFor(kept));
      expect(keptOp?.['summary']).toBe(kept.action);
    },
  );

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
    const session = createSession();
    applyFormExport(session as never, 'p1', locked, locked);
    applyFormExport(session as never, 'p1', withTag, withTag, { pathsAuthority: true });
    const yaml = session.get('p1')?.exportYaml ?? '';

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

  it('drops POST and keeps GET when both share /users/{userId}', () => {
    const rows = samplePathRows(2);
    const remaining = rows.filter((_, index) => index !== 0);
    const session = createSession();
    const locked = yamlFromPathRows(rows, { withOperationIds: true });
    applyFormExport(session as never, 'p1', locked, locked);
    const formYaml = yamlFromPathRows(remaining);
    applyFormExport(session as never, 'p1', formYaml, formYaml, { pathsAuthority: true });

    const swagger = resolveSwaggerDoc(session as never, 'p1', {
      buildFromForm: () =>
        ({
          openapi: '3.0.3',
          info: { title: 'stubby', version: '0.0.0' },
          paths: {},
        }) as never,
    });
    const item = swagger.paths['/users/{userId}'] as Record<string, unknown>;
    expect(item['post']).toBeUndefined();
    expect(item['get']).toMatchObject({
      summary: 'GET /users/{userId}',
      operationId: operationIdFor(remaining[0]!),
    });
    expect(parsePathsFromOpenApiPathsObject(swagger.paths)).toEqual([
      {
        path: '/users/{userId}',
        method: 'GET',
        action: 'GET /users/{userId}',
        tag: '',
      },
    ]);
  });
});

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

function operationIdFor(row: OpenApiPathRowForm): string {
  return `${row.method.toLowerCase()}_${row.path.replace(/[{}/]/g, '_')}`;
}

function yamlFromPathRows(
  rows: OpenApiPathRowForm[],
  options?: { withOperationIds?: boolean },
): string {
  const paths = buildOpenApiPathsFromRows(rows);
  if (options?.withOperationIds) {
    for (const row of rows) {
      const item = paths[row.path] as Record<string, unknown>;
      const op = item[row.method.toLowerCase()] as Record<string, unknown>;
      op['operationId'] = operationIdFor(row);
    }
  }
  return dump(
    {
      openapi: '3.0.3',
      info: { title: 'test', version: '1.0.0' },
      paths,
    },
    { lineWidth: -1, noRefs: true },
  );
}

function operationKeysFromPaths(paths: unknown): string[] {
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) {
    return [];
  }
  const keys: string[] = [];
  for (const [path, item] of Object.entries(paths as Record<string, unknown>)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    for (const [method, value] of Object.entries(item as Record<string, unknown>)) {
      if (
        !['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace'].includes(
          method.toLowerCase(),
        )
      ) {
        continue;
      }
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        continue;
      }
      keys.push(`${method.toUpperCase()} ${path}`);
    }
  }
  return keys.sort();
}
