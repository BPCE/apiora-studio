import { describe, expect, it } from 'vitest';
import { dump, load } from 'js-yaml';

import {
  applyCodeEditorYaml,
  applyFormExport,
  bootstrapSessionAfterPageHydrate,
  hydrateSessionFromServer,
  mergeFormExportIntoLockedDocument,
  mergeInfoPreserveUnknown,
  mergeComponentsRich,
  resolveEditorYaml,
  resolveHydrateContent,
  peekSessionHydrateYaml,
  resolveSwaggerDoc,
} from './project-spec-session.engine';
import {
  buildStubbyFormRebuild,
  MINIMAL_PROJECT_YAML,
  PETSTORE_YAML,
  yamlSectionAfter,
} from '../../../../../testing/fixtures/petstore.openapi';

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

describe('project-spec-session engine (cahier A–F)', () => {
  describe('A. new project', () => {
    it('keeps minimal contract across hydrate and editor resolve', () => {
      const session = createSession();
      hydrateSessionFromServer(session as never, 'p1', MINIMAL_PROJECT_YAML);

      expect(resolveEditorYaml(session as never, 'p1', 'fallback')).toContain('title: rere');
      expect(resolveEditorYaml(session as never, 'p1', 'fallback')).toContain('openapi:');
      expect(resolveEditorYaml(session as never, 'p1', 'fallback')).not.toContain('bpenapi');
      expect(resolveHydrateContent('p1', MINIMAL_PROJECT_YAML, session as never)).toContain(
        'paths: {}',
      );

      const doc = resolveSwaggerDoc(session as never, 'p1', {
        buildFromForm: () =>
          ({
            openapi: '3.0.0',
            info: { title: 'rere', version: '1.0.0' },
            paths: {},
            components: { schemas: {} },
          }) as never,
      });
      expect(doc.info['title']).toBe('rere');
      expect(doc.paths).toEqual({});
    });
  });

  describe('B. Petstore paste + info edits', () => {
    it('locks paste as exact editor text', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      expect(session.get('p1')?.exportLocked).toBe(true);
      expect(resolveEditorYaml(session as never, 'p1', 'fallback').trimEnd()).toBe(
        PETSTORE_YAML.trimEnd(),
      );
    });

    it('renames title without rewriting paths bytes', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      const beforePaths = yamlSectionAfter(PETSTORE_YAML, 'paths:');
      applyFormExport(
        session as never,
        'p1',
        buildStubbyFormRebuild(PETSTORE_YAML, { title: 'OpenAPI Petstore 2' }),
        buildStubbyFormRebuild(PETSTORE_YAML, { title: 'OpenAPI Petstore 2' }),
      );
      const next = session.get('p1')?.exportYaml ?? '';
      expect(next).toContain('title: OpenAPI Petstore 2');
      expect(yamlSectionAfter(next, 'paths:').trimEnd()).toBe(beforePaths.trimEnd());
    });

    it('keeps locked paths when form export has empty paths', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      const emptyPathsForm = `openapi: 3.0.0
info:
  title: Renamed Petstore
  version: 1.0.0
paths: {}
components:
  schemas: {}
`;
      applyFormExport(session as never, 'p1', emptyPathsForm, emptyPathsForm);
      const next = session.get('p1')?.exportYaml ?? '';
      expect(next).toContain('title: Renamed Petstore');
      expect(next).toContain('operationId: updatePet');
      expect(next).toContain('/pet');
    });

    it('does not rewrite locked tags when Paths stubby form is applied', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      const before = session.get('p1')?.exportYaml ?? '';
      const doc = load(PETSTORE_YAML) as Record<string, unknown>;
      const paths = (doc['paths'] ?? {}) as Record<string, unknown>;
      const stubbyPaths: Record<string, unknown> = {};
      for (const [path, item] of Object.entries(paths)) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          continue;
        }
        const stubbyItem: Record<string, unknown> = {};
        for (const [method, opValue] of Object.entries(item as Record<string, unknown>)) {
          if (!['get', 'put', 'post', 'delete', 'patch', 'head', 'options', 'trace'].includes(method)) {
            continue;
          }
          const op = opValue as Record<string, unknown>;
          stubbyItem[method] = {
            summary: op['summary'] ?? `${method.toUpperCase()} ${path}`,
            tags: ['API'],
            responses: { '200': { description: 'Success' } },
          };
        }
        stubbyPaths[path] = stubbyItem;
      }
      const stubbyYaml = dump(
        {
          openapi: doc['openapi'],
          info: doc['info'],
          paths: stubbyPaths,
          components: { schemas: {} },
        },
        { lineWidth: -1, noRefs: true },
      );
      applyFormExport(session as never, 'p1', stubbyYaml, stubbyYaml);
      const next = session.get('p1')?.exportYaml ?? '';
      expect(next).toBe(before);
      expect(next).toMatch(/tags:\s*\n\s*- pet/);
      expect(next).not.toMatch(/tags:\s*\n\s*- API\b/);
    });

    it('applies endpoint tag edits onto a locked export', () => {
      const locked = dump({
        openapi: '3.0.3',
        info: { title: 'test', version: '1.0.0' },
        paths: {
          '/users': {
            get: {
              summary: 'GET users',
              tags: ['user'],
              operationId: 'getUsers',
              responses: { '200': { description: 'OK' } },
            },
            post: {
              summary: 'POST users',
              tags: ['user'],
              operationId: 'postUsers',
              responses: { '200': { description: 'OK' } },
            },
          },
        },
      });
      const next = dump({
        openapi: '3.0.3',
        info: { title: 'test', version: '1.0.0' },
        tags: [{ name: 'user' }, { name: 'order' }],
        paths: {
          '/users': {
            get: {
              summary: 'GET users',
              tags: ['user'],
              deprecated: false,
              responses: {},
              'x-error-style': 'rfc7807',
              'x-error-mapping': [],
            },
            post: {
              summary: 'POST users',
              tags: ['order'],
              deprecated: false,
              responses: {},
              'x-error-style': 'rfc7807',
              'x-error-mapping': [],
            },
          },
        },
      });

      const merged = mergeFormExportIntoLockedDocument(locked, next);
      expect(merged).toMatch(/tags:\s*\n\s*- order/);
    });

    it('adds path parameters from a new path template', () => {
      const locked = dump({
        openapi: '3.0.3',
        info: { title: 'test', version: '1.0.0' },
        paths: {},
      });
      const next = dump({
        openapi: '3.0.3',
        info: { title: 'test', version: '1.0.0' },
        paths: {
          '/users/{userId}': {
            get: {
              summary: 'Get user',
              responses: { '200': { description: 'Success' } },
            },
          },
        },
      });
      const merged = mergeFormExportIntoLockedDocument(locked, next);
      expect(merged).toContain('name: userId');
      expect(merged).toMatch(/in:\s*path/);
    });

    it('bootstrap hydrate does not rewrite locked export via Paths form', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      const before = session.get('p1')?.exportYaml ?? '';
      bootstrapSessionAfterPageHydrate(
        session as never,
        'p1',
        PETSTORE_YAML,
        buildStubbyFormRebuild(PETSTORE_YAML),
        `${PETSTORE_YAML}\nx-apiora-needs:\n  whos: Teams\n`,
      );
      expect(session.get('p1')?.exportYaml).toBe(before);
      expect(session.get('p1')?.persistedYaml).toContain('x-apiora-needs');
    });

    it('preserves oauth scope descriptions when form rebuilds tautologies', () => {
      const locked = {
        securitySchemes: {
          petstore_auth: {
            type: 'oauth2',
            flows: {
              implicit: {
                authorizationUrl: 'http://example/oauth',
                scopes: {
                  'write:pets': 'modify pets in your account',
                  'read:pets': 'read your pets',
                },
              },
            },
          },
        },
      };
      const next = {
        securitySchemes: {
          petstore_auth: {
            type: 'oauth2',
            flows: {
              implicit: {
                authorizationUrl: 'http://example/oauth',
                scopes: {
                  'write:pets': 'write:pets',
                  'read:pets': 'read:pets',
                },
              },
            },
          },
        },
      };
      const merged = mergeComponentsRich(locked, next) as {
        securitySchemes: {
          petstore_auth: {
            flows: { implicit: { scopes: Record<string, string> } };
          };
        };
      };
      expect(merged.securitySchemes.petstore_auth.flows.implicit.scopes['write:pets']).toBe(
        'modify pets in your account',
      );
      expect(merged.securitySchemes.petstore_auth.flows.implicit.scopes['read:pets']).toBe(
        'read your pets',
      );
    });

    it('clears description when form omits it', () => {
      const doc = load(buildStubbyFormRebuild(PETSTORE_YAML)) as Record<string, unknown>;
      const info = { ...(doc['info'] as Record<string, unknown>) };
      delete info['description'];
      doc['info'] = info;
      const withoutDescription = dump(doc, { lineWidth: -1, noRefs: true });
      const merged = mergeFormExportIntoLockedDocument(PETSTORE_YAML, withoutDescription);
      expect(merged).not.toContain('special-key');
      expect(merged).toContain('paths:');
    });

    it('merges Modeling schema property edits into a locked Petstore contract', () => {
      const lockedDoc = load(PETSTORE_YAML) as Record<string, unknown>;
      const components = {
        ...((lockedDoc['components'] as Record<string, unknown>) ?? {}),
      };
      const schemas = {
        ...((components['schemas'] as Record<string, unknown>) ?? {}),
      };
      const order = {
        ...((schemas['Order'] as Record<string, unknown>) ?? {}),
      };
      const properties = {
        ...((order['properties'] as Record<string, unknown>) ?? {}),
        test: { type: 'string' },
      };
      schemas['Order'] = { ...order, properties };
      components['schemas'] = schemas;
      lockedDoc['components'] = components;
      // Keep locked path ops so infoOnlyOverlay would previously short-circuit.
      const nextExport = dump(lockedDoc, { lineWidth: -1, noRefs: true });

      const merged = mergeFormExportIntoLockedDocument(PETSTORE_YAML, nextExport);
      expect(merged).toContain('test:');
      expect(merged).toContain('operationId: updatePet');
      const parsed = load(merged) as Record<string, unknown>;
      const mergedOrder = (
        (parsed['components'] as Record<string, unknown>)['schemas'] as Record<string, unknown>
      )['Order'] as { properties: Record<string, unknown> };
      expect(mergedOrder.properties['test']).toEqual({ type: 'string' });
      expect(mergedOrder.properties['id']).toBeTruthy();
    });

    it('does not resurrect a renamed modeling schema in the locked export', () => {
      const session = createSession();
      hydrateSessionFromServer(session as never, 'p1', MINIMAL_PROJECT_YAML);

      const withModel1 = `openapi: 3.0.0
info:
  title: rere
  version: 1.0.0
paths: {}
components:
  schemas:
    Model1:
      type: object
`;
      applyFormExport(session as never, 'p1', withModel1, withModel1);

      const withUser = `openapi: 3.0.0
info:
  title: rere
  version: 1.0.0
paths: {}
components:
  schemas:
    user:
      type: object
`;
      applyFormExport(session as never, 'p1', withUser, withUser);

      const exportYaml = session.get('p1')?.exportYaml ?? '';
      expect(exportYaml).toContain('user:');
      expect(exportYaml).not.toMatch(/^\s*Model1:/m);

      const hydrated = resolveHydrateContent('p1', MINIMAL_PROJECT_YAML, session as never);
      expect(hydrated).toContain('user:');
      expect(hydrated).not.toMatch(/^\s*Model1:/m);
    });

    it('does not accumulate intermediate x-* extension keys', () => {
      expect(
        mergeInfoPreserveUnknown(
          { title: 'A', 'x-v': '', 'x-ve': '' },
          { title: 'A', 'x-vendor': {} },
        ),
      ).toEqual({ title: 'A', 'x-vendor': {} });
    });
  });

  describe('C. clear editor', () => {
    it('clears swagger and survives tab hydrate without resurrecting Petstore', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      applyCodeEditorYaml(session as never, 'p1', '', '');

      expect(resolveEditorYaml(session as never, 'p1', PETSTORE_YAML)).toBe('');
      const swagger = resolveSwaggerDoc(session as never, 'p1', {
        codeEditorOpen: false,
        buildFromForm: () =>
          ({
            openapi: '3.0.0',
            info: { title: 'From form', version: '1.0.0' },
            paths: { '/pet': {} },
            components: { schemas: {} },
          }) as never,
      });
      expect(swagger.paths).toEqual({});
      expect(String(swagger.info['title'] ?? '')).toBe('');

      const hydrated = resolveHydrateContent('p1', PETSTORE_YAML, session as never);
      expect(hydrated).not.toContain('operationId:');
      expect(hydrated).not.toContain('OpenAPI Petstore');
    });

    it('clears swagger immediately while code editor is open and blank', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      const doc = resolveSwaggerDoc(session as never, 'p1', {
        preferCodeYaml: '  ',
        codeEditorOpen: true,
        buildFromForm: () =>
          ({
            openapi: '3.0.0',
            info: { title: 'From form', version: '1.0.0' },
            paths: { '/pet': {} },
            components: { schemas: {} },
          }) as never,
      });
      expect(doc.paths).toEqual({});
    });
  });

  describe('E. x-apiora-* never on user contract', () => {
    it('strips studio keys from locked editor yaml but keeps them in persisted', () => {
      const session = createSession();
      const withStudio = `${PETSTORE_YAML.trimEnd()}
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: Teams
x-apiora-endpoints:
  endpoints: []
`;
      applyCodeEditorYaml(session as never, 'p1', withStudio, withStudio);
      const editor = resolveEditorYaml(session as never, 'p1', 'fallback');
      expect(editor).not.toContain('x-apiora-');
      expect(editor).toContain('paths:');
      expect(session.get('p1')?.persistedYaml).toContain('x-apiora-needs');
    });
  });

  describe('F. export surface', () => {
    it('resolveEditorYaml is the download surface and has no x-apiora', () => {
      const session = createSession();
      applyCodeEditorYaml(
        session as never,
        'p1',
        `${MINIMAL_PROJECT_YAML.trimEnd()}\nx-apiora-needs:\n  whos: x\n`,
        `${MINIMAL_PROJECT_YAML.trimEnd()}\nx-apiora-needs:\n  whos: x\n`,
      );
      expect(resolveEditorYaml(session as never, 'p1', 'fallback')).not.toContain('x-apiora-');
    });
  });

  describe('peekSessionHydrateYaml (tab navigation cache)', () => {
    it('returns null when the session is empty', () => {
      const session = createSession();
      expect(peekSessionHydrateYaml(session as never, 'p1')).toBeNull();
    });

    it('returns persisted YAML when present so tabs can skip getSpec', () => {
      const session = createSession();
      hydrateSessionFromServer(session as never, 'p1', MINIMAL_PROJECT_YAML);
      expect(peekSessionHydrateYaml(session as never, 'p1')).toContain('title: rere');
      expect(session.get('p1')?.lastServerOps).toBeGreaterThanOrEqual(0);
    });

    it('returns empty OpenAPI YAML for a locked cleared contract', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', '', '');
      expect(peekSessionHydrateYaml(session as never, 'p1')).toContain('openapi:');
    });

    it('returns null when an unlocked session fell behind the last server ops count', () => {
      const session = createSession();
      hydrateSessionFromServer(session as never, 'p1', PETSTORE_YAML);
      const previous = session.get('p1')!;
      session.set('p1', {
        ...previous,
        persistedYaml: MINIMAL_PROJECT_YAML,
        exportYaml: MINIMAL_PROJECT_YAML,
        exportLocked: false,
        lastServerOps: 20,
      });
      expect(peekSessionHydrateYaml(session as never, 'p1')).toBeNull();
    });
  });

  describe('G. single source of truth', () => {
    const stubbyForm = () =>
      ({
        openapi: '3.0.0',
        info: { title: 'From form', version: '9.9.9' },
        paths: { '/should-not-appear': {} },
        components: { schemas: {} },
      }) as never;

    it('writes canonical doc + origin atomically on hydrate, form, and code', () => {
      const session = createSession();
      hydrateSessionFromServer(session as never, 'p1', MINIMAL_PROJECT_YAML);
      expect(session.get('p1')?.origin).toBe('server');
      expect(session.get('p1')?.doc.info['title']).toBe('rere');

      applyFormExport(
        session as never,
        'p1',
        MINIMAL_PROJECT_YAML.replace('title: rere', 'title: Live form'),
        MINIMAL_PROJECT_YAML.replace('title: rere', 'title: Live form'),
      );
      expect(session.get('p1')?.origin).toBe('form');
      expect(session.get('p1')?.doc.info['title']).toBe('Live form');
      expect(session.get('p1')?.exportYaml).toContain('title: Live form');

      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      expect(session.get('p1')?.origin).toBe('code');
      expect(String(session.get('p1')?.doc.info['title'] ?? '')).toContain('Petstore');
    });

    it('serves Swagger from session.doc and ignores a stubby form rebuild', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);

      const swagger = resolveSwaggerDoc(session as never, 'p1', {
        buildFromForm: stubbyForm,
      });
      expect(String(swagger.info['title'] ?? '')).toContain('Petstore');
      expect(swagger.paths['/should-not-appear']).toBeUndefined();
      expect(Object.keys(swagger.paths).length).toBeGreaterThan(0);
    });

    it('does not let Swagger mutate the session document', () => {
      const session = createSession();
      hydrateSessionFromServer(session as never, 'p1', MINIMAL_PROJECT_YAML);
      const swagger = resolveSwaggerDoc(session as never, 'p1', { buildFromForm: stubbyForm });
      swagger.info['title'] = 'hacked';
      expect(session.get('p1')?.doc.info['title']).toBe('rere');
    });

    it('keeps last valid session doc when Code YAML is invalid', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      const swagger = resolveSwaggerDoc(session as never, 'p1', {
        preferCodeYaml: 'not: yaml: [[[',
        codeEditorOpen: true,
        buildFromForm: stubbyForm,
      });
      expect(String(swagger.info['title'] ?? '')).toContain('Petstore');
    });

    it('does not resurrect disk spec when hydrating after a locked paste', () => {
      const session = createSession();
      applyCodeEditorYaml(session as never, 'p1', PETSTORE_YAML, PETSTORE_YAML);
      hydrateSessionFromServer(session as never, 'p1', MINIMAL_PROJECT_YAML);

      expect(session.get('p1')?.exportLocked).toBe(true);
      expect(resolveEditorYaml(session as never, 'p1', MINIMAL_PROJECT_YAML)).toContain('/pet');
      expect(resolveEditorYaml(session as never, 'p1', MINIMAL_PROJECT_YAML)).not.toContain(
        'title: rere',
      );
      expect(String(session.get('p1')?.doc.info['title'] ?? '')).toContain('Petstore');
    });
  });
});
