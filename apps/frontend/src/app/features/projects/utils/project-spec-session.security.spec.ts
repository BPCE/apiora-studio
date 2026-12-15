import { parseSecurityFromOpenApiYaml } from '@apiora/studio-spec';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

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
