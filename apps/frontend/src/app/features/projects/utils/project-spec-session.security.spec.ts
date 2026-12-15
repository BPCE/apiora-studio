import { parseSecurityFromOpenApiYaml } from '@apiora/studio-spec';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { updateSecuritySchemeAt } from '../pages/project-security/project-security-form.util';
import { patchSecurityYaml } from './project-spec-session.security';

const SOURCE = `openapi: 3.0.3
info: { title: Library, version: '1' }
security:
  - BearerAuth: []
paths:
  /books:
    get:
      summary: 'List books' # retain this comment
      x-trace: [catalog, public]
      responses: {}
    post:
      security: [{ OAuth: [write], CatalogKey: [] }, {}]
      responses: {}
components:
  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
      description: Library access
      x-owner: Catalog
    Mutual: { type: mutualTLS }
`;

describe('Security form YAML edits', () => {
  it('edits only the requested operation and preserves unsupported schemes and comments', () => {
    const form = parseSecurityFromOpenApiYaml(SOURCE);
    const result = patchSecurityYaml(SOURCE, form, {
      ...form,
      endpointOverrides: {
        ...form.endpointOverrides,
        'GET /books': [{ scheme: 'CatalogKey', scopes: [] }],
      },
    });
    expect(result).toContain("summary: 'List books' # retain this comment");
    const expected = parse(SOURCE);
    expected.paths['/books'].get.security = [{ CatalogKey: [] }];
    expect(parse(result)).toEqual(expected);
  });
  it('rejects shared requirements instead of modifying another operation', () => {
    const source = SOURCE.replace(
      'security:\n  - BearerAuth: []',
      'security: &defaults [{ BearerAuth: [] }]',
    ).replace('get:', 'get:\n      security: *defaults');
    const form = parseSecurityFromOpenApiYaml(source);
    expect(() =>
      patchSecurityYaml(source, form, {
        ...form,
        endpointOverrides: { ...form.endpointOverrides, 'GET /books': [] },
      }),
    ).toThrow();
  });
  it('refuses to create phantom operations', () => {
    const form = parseSecurityFromOpenApiYaml(SOURCE);
    expect(() =>
      patchSecurityYaml(SOURCE, form, {
        ...form,
        endpointOverrides: { ...form.endpointOverrides, 'POST /missing': [] },
      }),
    ).toThrow('Unknown operation');
  });
});

describe('Security scheme type changes', () => {
  it('preserves metadata, comments and other schemes when switching to API key', () => {
    const source = SOURCE.replace('x-owner: Catalog', 'x-owner: Catalog # keep ownership');
    const before = parseSecurityFromOpenApiYaml(source);
    const after = updateSecuritySchemeAt(before, 0, {
      type: 'api-key',
      apiKeyName: 'X-Catalog-Key',
    });
    const yaml = patchSecurityYaml(source, before, after);
    expect(yaml).toContain('x-owner: Catalog # keep ownership');
    expect(parse(yaml).components.securitySchemes).toEqual({
      BearerAuth: {
        type: 'apiKey',
        name: 'X-Catalog-Key',
        in: 'header',
        description: 'Library access',
        'x-owner': 'Catalog',
      },
      Mutual: { type: 'mutualTLS' },
    });
  });

  it('drops bearerFormat when switching between HTTP methods', () => {
    const before = parseSecurityFromOpenApiYaml(SOURCE);
    const after = updateSecuritySchemeAt(before, 0, { type: 'http-basic' });
    expect(
      parse(patchSecurityYaml(SOURCE, before, after)).components.securitySchemes.BearerAuth,
    ).toEqual({
      type: 'http',
      scheme: 'basic',
      description: 'Library access',
      'x-owner': 'Catalog',
    });
  });

  it('removes only obsolete OAuth scopes and retains other requirements', () => {
    const source = SOURCE.replace(
      '    BearerAuth:',
      `    OAuth:
      type: oauth2
      flows:
        clientCredentials:
          tokenUrl: https://example.test/token
          scopes: { write: 'Update the catalog' }
    BearerAuth:`,
    ).replace('  - BearerAuth: []', '  - OAuth: [write]\n  - BearerAuth: []');
    const before = parseSecurityFromOpenApiYaml(source);
    const after = updateSecuritySchemeAt(before, 0, { type: 'api-key' });
    const result = parse(patchSecurityYaml(source, before, after));
    expect(result.security).toEqual([{ OAuth: [] }, { BearerAuth: [] }]);
    expect(result.paths['/books'].post.security).toEqual([{ OAuth: [], CatalogKey: [] }, {}]);
    expect(result.components.securitySchemes.OAuth).toEqual({
      type: 'apiKey',
      name: 'X-API-Key',
      in: 'header',
    });
  });

  it('keeps Swagger 2 definitions native and removes API key fields on switch to Basic', () => {
    const source = `swagger: '2.0'
info: { title: Library, version: '1' }
paths: {}
securityDefinitions:
  Catalog: {type: apiKey, in: header, name: X-Catalog-Key, x-id: catalog}
`;
    const before = parseSecurityFromOpenApiYaml(source);
    const after = updateSecuritySchemeAt(before, 0, { type: 'http-basic' });
    const doc = parse(patchSecurityYaml(source, before, after));
    expect(doc.securityDefinitions.Catalog).toEqual({ type: 'basic', 'x-id': 'catalog' });
    expect(doc.components).toBeUndefined();
  });
});
