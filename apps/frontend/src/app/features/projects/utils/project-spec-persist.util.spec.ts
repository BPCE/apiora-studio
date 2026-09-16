import { describe, expect, it } from 'vitest';

import { ProjectSpecSessionService } from '../services/project-spec-session.service';
import { applyCodeEditorYaml } from './project-spec-session.engine';
import {
  mergeInfoWithLatestProjectState,
  mergeOpenApiSpecExtras,
  parseServerSpecState,
  resolveOpenApiInfoTitle,
  resolveSessionPersistYaml,
} from './project-spec-persist.util';

describe('resolveOpenApiInfoTitle', () => {
  it('prefers openapi yaml title when both are present', () => {
    expect(resolveOpenApiInfoTitle('Payments API', 'OpenAPI Petstore 2')).toBe(
      'OpenAPI Petstore 2',
    );
  });

  it('returns yaml title when both match', () => {
    expect(resolveOpenApiInfoTitle('Payments API', 'Payments API')).toBe('Payments API');
  });

  it('falls back when one side is empty', () => {
    expect(resolveOpenApiInfoTitle('', 'From yaml')).toBe('From yaml');
    expect(resolveOpenApiInfoTitle('From db', '')).toBe('From db');
  });
});

describe('mergeInfoWithLatestProjectState', () => {
  it('keeps yaml info title as the contract source of truth', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Stale YAML title
  version: 2.0.0
  description: From file
paths: {}
`;
    const merged = mergeInfoWithLatestProjectState(
      {
        id: 'p1',
        workspaceId: 'w1',
        title: 'Authoritative DB title',
        slug: 'authoritative-db-title',
        description: '',
        projectType: 'rest',
        specFamily: 'openapi',
        specVersion: '3.0.3',
        documentVersion: '1.0.0',
        currentStep: 'info',
    activeRulesetId: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      yaml,
    );

    expect(merged.title).toBe('Stale YAML title');
    expect(merged.version).toBe('2.0.0');
    expect(merged.description).toBe('From file');
  });
});

describe('parseServerSpecState', () => {
  it('parses info and studio snapshots from yaml', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Payments API
  version: 1.0.0
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: API consumers
  whats:
    - what: List payments
      rows:
        - how: GET /payments
          inputs: ""
          outputs: payment list
          goal: browse payments
paths: {}
`;
    const server = parseServerSpecState(yaml);

    expect(server.info.title).toBe('Payments API');
    expect(server.snapshots.needs?.whats[0]?.what).toBe('List payments');
  });
});

describe('mergeOpenApiSpecExtras', () => {
  it('keeps server sections not overridden by the active tab', () => {
    const server = {
      paths: { '/users': {} },
      components: { schemas: { User: { type: 'object' } } },
      tags: [{ name: 'Users' }],
      security: [{ bearerAuth: [] }],
    };

    const merged = mergeOpenApiSpecExtras(server, {
      paths: { '/orders': {} },
    });

    expect(merged.paths).toEqual({ '/orders': {} });
    expect(merged.components).toEqual(server.components);
    expect(merged.tags).toEqual(server.tags);
    expect(merged.security).toEqual(server.security);
  });
});

describe('resolveSessionPersistYaml', () => {
  const pasted = `openapi: 3.0.2
info:
  title: Swagger Petstore
  version: 1.0.0
tags:
  - name: pet
    description: Everything about your Pets
    externalDocs:
      description: Find out more
      url: http://swagger.io
paths:
  /pet:
    post:
      summary: Add a new pet to the store
`;

  const stubbyDump = `openapi: 3.0.2
info:
  title: Swagger Petstore
  version: 1.0.0
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: kept
  whats: []
tags:
  - name: pet
paths:
  /pet:
    post:
      summary: Add a new pet to the store
`;

  it('persists locked export plus studio extensions, not a stubby form rebuild', () => {
    const session = new ProjectSpecSessionService();
    applyCodeEditorYaml(session, 'p1', pasted, stubbyDump);

    const yaml = resolveSessionPersistYaml(session, 'p1', stubbyDump);
    expect(yaml).toContain('Swagger Petstore');
    expect(yaml).toContain('externalDocs');
    expect(yaml).toContain('http://swagger.io');
    expect(yaml).toContain('x-apiora-needs');
    expect(yaml).toContain('whos: kept');
  });

  it('falls back when the session is empty', () => {
    const session = new ProjectSpecSessionService();
    expect(resolveSessionPersistYaml(session, 'p1', 'fallback-yaml')).toBe('fallback-yaml');
  });
});
