import { dump } from 'js-yaml';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type { Project } from '@apiora/contracts';
import {
  buildSecuritySchemesComponent,
  createEmptySecurityScheme,
} from '@apiora/studio-spec';

import { ProjectSpecSessionService } from '../services/project-spec-session.service';
import type { ProjectsService } from '../services/projects.service';
import {
  applyCodeEditorYaml,
  applyFormExport,
  EMPTY_OPENAPI_YAML,
} from './project-spec-session.engine';
import {
  mergeInfoWithLatestProjectState,
  parseServerSpecState,
  persistProjectStepSpec,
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

  it('keeps an empty yaml title instead of filling the project name', () => {
    const yaml = `openapi: 3.0.3
info:
  title: ""
  version: ""
paths: {}
`;
    const merged = mergeInfoWithLatestProjectState(
      {
        id: 'p1',
        workspaceId: 'w1',
        title: 'test',
        slug: 'test',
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

    expect(merged.title).toBe('');
    expect(merged.version).toBe('');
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

  it('persists empty OpenAPI plus extensions when the locked export is blank', () => {
    const session = new ProjectSpecSessionService();
    const persisted = `${EMPTY_OPENAPI_YAML.trimEnd()}
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: kept
  whats: []
`;
    applyCodeEditorYaml(session, 'p1', '   \n', persisted);

    const yaml = resolveSessionPersistYaml(session, 'p1', 'fallback-yaml');
    expect(yaml).toContain('openapi:');
    expect(yaml).toContain('x-apiora-needs');
    expect(yaml).toContain('whos: kept');
    expect(yaml).not.toBe('fallback-yaml');
  });

  it('includes securitySchemes in persist yaml only when they are already in the form export', () => {
    const session = new ProjectSpecSessionService();
    const locked = `openapi: 3.0.3
info:
  title: rere
  version: 1.0.0
paths: {}
`;
    applyCodeEditorYaml(session, 'p1', locked, locked);

    applyFormExport(session, 'p1', locked, locked);
    expect(resolveSessionPersistYaml(session, 'p1', locked)).not.toContain('BearerAuth');

    const schemes = buildSecuritySchemesComponent([
      { ...createEmptySecurityScheme(), name: 'BearerAuth', type: 'http-bearer' },
    ]);
    const withSchemes = dump({
      openapi: '3.0.3',
      info: { title: 'rere', version: '1.0.0' },
      paths: {},
      components: { securitySchemes: schemes },
    });
    applyFormExport(session, 'p1', withSchemes, withSchemes);

    const yaml = resolveSessionPersistYaml(session, 'p1', withSchemes);
    expect(yaml).toContain('BearerAuth');
    expect(yaml).toContain('bearer');
  });
});

describe('persistProjectStepSpec', () => {
  const project: Project = {
    id: 'p1',
    workspaceId: 'w1',
    title: 'rere',
    slug: 'rere',
    description: '',
    projectType: 'rest',
    specFamily: 'openapi',
    specVersion: '3.0.3',
    documentVersion: '1.0.0',
    currentStep: 'info',
    activeRulesetId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const yaml = `openapi: 3.0.3
info:
  title: Swagger Petstore
  version: 1.0.0
tags:
  - name: pet
    externalDocs:
      url: http://swagger.io
paths:
  /pet:
    post:
      summary: Add a new pet to the store
`;

  it('PUTs the given yaml and PATCHes currentStep without GET', () => {
    const getSpec = vi.fn();
    const saveSpec = vi.fn(() => of({ format: 'yaml' as const, content: 'ignored-disk' }));
    const update = vi.fn(() => of({ ...project, currentStep: 'needs' as const }));
    const service = { getSpec, saveSpec, update } as unknown as ProjectsService;

    const source = `${yaml}\n  `;
    persistProjectStepSpec(service, project, 'needs', source).subscribe((saved) => {
      expect(saved.yaml).toBe(source);
      expect(saved.info.title).toBe('Swagger Petstore');
      expect(saved.project.currentStep).toBe('needs');
    });

    expect(getSpec).not.toHaveBeenCalled();
    expect(saveSpec).toHaveBeenCalledWith('p1', source);
    expect(update).toHaveBeenCalledWith('p1', { currentStep: 'needs' });
  });
});
