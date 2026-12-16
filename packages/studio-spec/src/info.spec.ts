import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { APIORA_ENDPOINTS_EXTENSION_KEY, createEmptyEndpointsDoc } from './endpoints';
import { APIORA_NEEDS_EXTENSION_KEY, createEmptyOpenApiNeedsForm } from './needs';
import {
  applyDocumentTagName,
  buildOpenApiDocument,
  buildOpenApiSpecYaml,
  buildOpenApiSpecYamlForExport,
  omitApioraNeedsFromOpenApiDocument,
  parseInfoFromOpenApiYaml,
  parseOpenApiSpecVersion,
  readDocumentTagName,
  stripApioraStudioExtensionsFromYaml,
} from './info';
import { createEmptyOpenApiInfoForm } from './info';

describe('openapi-spec-info.util', () => {
  it.each(['\n', '\r\n'])('keeps scalar line breaks before Studio metadata (%j)', (eol) => {
    const contract = ['# note', 'x-description: |+', '  text  ', '', '', ''].join(eol);
    expect(stripApioraStudioExtensionsFromYaml(contract + 'x-apiora-needs: {}' + eol)).toBe(
      contract,
    );
  });

  it('writes the global API tag after servers and before paths', () => {
    const info = createEmptyOpenApiInfoForm();
    info.title = 'Orders with lists';
    info.version = '1.0.0';
    const yaml = buildOpenApiSpecYaml(info, '2.0', {
      paths: { '/orders': {} },
      components: { schemas: {} },
      tags: applyDocumentTagName(undefined, 'orders'),
    });
    const tagsAt = yaml.indexOf('\ntags:');
    const pathsAt = yaml.indexOf('\npaths:');
    expect(tagsAt).toBeGreaterThan(yaml.indexOf('\ninfo:'));
    expect(pathsAt).toBeGreaterThan(tagsAt);
    expect(yaml).toContain('name: orders');
  });

  it('keeps the global API tag separate from operation tags', () => {
    const tags = applyDocumentTagName([{ name: 'orders' }, { name: 'users' }], 'platform', [
      'orders',
      'users',
    ]);
    expect(tags).toEqual([{ name: 'platform' }, { name: 'orders' }, { name: 'users' }]);
    expect(readDocumentTagName(tags, ['orders', 'users'], 'platform')).toBe('platform');
    expect(readDocumentTagName([{ name: 'orders' }], ['orders'])).toBe('');
  });

  it('keeps default servers when the yaml omits servers', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Customer API
  version: 1.0.0
paths: {}
`;

    expect(parseOpenApiSpecVersion(yaml)).toBe('3.0.3');
    expect(parseInfoFromOpenApiYaml(yaml)).toMatchObject({
      title: 'Customer API',
      version: '1.0.0',
      description: '',
    });
    expect(parseInfoFromOpenApiYaml(yaml).servers).toHaveLength(2);
  });

  it('reads swagger 2.0 instead of defaulting to OpenAPI 3.0.3', () => {
    const yaml = `swagger: "2.0"
info:
  title: Legacy API
  version: 1.0.0
host: api.example.com
basePath: /v1
paths: {}
`;
    expect(parseOpenApiSpecVersion(yaml)).toBe('2.0');
    expect(parseInfoFromOpenApiYaml(yaml).servers).toEqual([
      { url: 'https://api.example.com/v1', description: '' },
    ]);
    expect(
      buildOpenApiSpecYaml(parseInfoFromOpenApiYaml(yaml), '2.0', {
        paths: {},
        components: { schemas: {} },
      }),
    ).toContain('swagger:');
  });

  it('parses an explicit empty servers array', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Customer API
  version: 1.0.0
servers: []
paths: {}
`;

    expect(parseInfoFromOpenApiYaml(yaml).servers).toEqual([]);
  });

  it('persists studio extensions even when empty', () => {
    const yaml = buildOpenApiSpecYaml(
      {
        ...createEmptyOpenApiInfoForm(),
        title: 'API',
        version: '1.0.0',
        servers: [],
      },
      '3.0.3',
      { paths: {}, components: { schemas: {} } },
      createEmptyOpenApiNeedsForm(),
      createEmptyEndpointsDoc(),
    );

    expect(yaml).toContain('servers: []');
    expect(yaml).toContain(`${APIORA_NEEDS_EXTENSION_KEY}:`);
    expect(yaml).toContain(`${APIORA_ENDPOINTS_EXTENSION_KEY}:`);
    expect(yaml).toContain('endpoints: []');
    expect(parseInfoFromOpenApiYaml(yaml).servers).toEqual([]);
  });

  it('parses servers, contact, and license', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Payments API
  version: 2.0.0
  description: Handles payments
  contact:
    name: API Team
    email: api@example.com
  license:
    name: MIT
    url: https://opensource.org/licenses/MIT
servers:
  - url: https://api.example.com/v1
    description: Production
paths: {}
`;

    expect(parseInfoFromOpenApiYaml(yaml)).toEqual({
      title: 'Payments API',
      version: '2.0.0',
      description: 'Handles payments',
      servers: [{ url: 'https://api.example.com/v1', description: 'Production' }],
      contact: { name: 'API Team', email: 'api@example.com' },
      license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
      extensions: [],
    });
  });

  it('parses and persists info x-extensions', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Billing API
  version: 1.0.0
  x-vendor-tag: billing
  x-logo:
    url: https://example.com/logo.svg
paths: {}
`;

    expect(parseInfoFromOpenApiYaml(yaml).extensions).toEqual([
      { key: 'x-vendor-tag', value: 'billing' },
      { key: 'x-logo', value: '{"url":"https://example.com/logo.svg"}' },
    ]);

    const built = buildOpenApiSpecYaml(
      {
        ...createEmptyOpenApiInfoForm(),
        title: 'Billing API',
        version: '1.0.0',
        servers: [],
        extensions: [
          { key: 'x-vendor-tag', value: 'billing' },
          { key: 'x-logo', value: '{"url":"https://example.com/logo.svg"}' },
        ],
      },
      '3.0.3',
      { paths: {}, components: { schemas: {} } },
    );

    expect(built).toContain('x-vendor-tag: billing');
    expect(built).toContain('x-logo:');
    expect(built).toContain('url: https://example.com/logo.svg');
  });

  it('builds yaml from info form values', () => {
    const yaml = buildOpenApiSpecYaml(
      {
        ...createEmptyOpenApiInfoForm(),
        title: 'Payments API',
        version: '2.0.0',
        description: 'Handles payments',
        servers: [{ url: 'https://api.example.com/v1', description: 'Production' }],
        contact: { name: 'API Team', email: 'api@example.com' },
        license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
      },
      '3.0.3',
    );

    expect(yaml).toContain('title: Payments API');
    expect(yaml).toContain('version: 2.0.0');
    expect(yaml).toContain('description: Handles payments');
    expect(yaml).toContain('url: https://api.example.com/v1');
    expect(yaml).toContain('paths: {}');
    expect(yaml).not.toContain('schemas: {}');
    expect(yaml).not.toContain('components:');
  });

  it('persists an empty title so lint can report a missing info.title', () => {
    const yaml = buildOpenApiSpecYaml(
      {
        ...createEmptyOpenApiInfoForm(),
        title: '',
        version: '1.0.0',
      },
      '3.0.3',
    );

    expect(yaml).toContain('title:');
    expect(yaml).not.toContain('Untitled API');
    expect(
      buildOpenApiDocument(
        { ...createEmptyOpenApiInfoForm(), title: '', version: '1.0.0' },
        '3.0.3',
        undefined,
        null,
        null,
        { preview: true },
      ).info['title'],
    ).toBe('Untitled API');
  });

  it('parses an explicit empty title and version', () => {
    const yaml = `openapi: 3.0.3
info:
  title: ""
  version: ""
paths: {}
`;

    expect(parseInfoFromOpenApiYaml(yaml)).toMatchObject({
      title: '',
      version: '',
    });
  });

  it('builds an OpenAPI document for Swagger UI preview', () => {
    const doc = buildOpenApiDocument(
      {
        ...createEmptyOpenApiInfoForm(),
        title: 'Health API',
        version: '1.0.0',
        servers: [{ url: 'https://api.example.com', description: '' }],
      },
      '3.0.3',
    );

    expect(doc.openapi).toBe('3.0.3');
    expect(doc.info['title']).toBe('Health API');
    expect(doc.servers).toEqual([{ url: 'https://api.example.com' }]);
  });

  it('omits x-apiora-needs from export yaml', () => {
    const needs = createEmptyOpenApiNeedsForm();
    needs.whos = 'Partners';

    const yaml = buildOpenApiSpecYamlForExport(
      { ...createEmptyOpenApiInfoForm(), title: 'API', version: '1.0.0' },
      '3.0.3',
      { paths: {}, components: { schemas: {} } },
      needs,
    );

    expect(yaml).not.toContain(`${APIORA_NEEDS_EXTENSION_KEY}:`);
    expect(yaml).not.toContain('whos: Partners');
    expect(yaml).toContain('title: API');
  });

  it('keeps other x-* extensions when omitting x-apiora-needs', () => {
    const doc = omitApioraNeedsFromOpenApiDocument({
      openapi: '3.0.3',
      info: {
        title: 'API',
        version: '1.0.0',
        'x-vendor-tag': 'billing',
      },
      paths: {},
      components: { schemas: {} },
      'x-global-flag': true,
      [APIORA_NEEDS_EXTENSION_KEY]: { whos: 'internal' },
    });

    expect(doc[APIORA_NEEDS_EXTENSION_KEY]).toBeUndefined();
    expect(doc['x-global-flag']).toBe(true);
    expect(doc.info['x-vendor-tag']).toBe('billing');
  });
});

describe.each(['\n', '\r\n'])('Studio metadata removal with %j', (eol) => {
  it.each(['"x-public-note"', "'x-public-note'", 'x-public-note'])(
    'keeps the following %s property',
    (key) => {
      const header =
        ['openapi: 3.1.0', 'info:', '  title: Catalog', "  version: '1.0.0'", 'paths: {}', ''].join(
          eol,
        ) + eol;
      const note = [key + ': |+', '  Must survive', '', ''].join(eol);
      expect(stripApioraStudioExtensionsFromYaml(header + 'x-apiora-needs: {}' + eol + note)).toBe(
        header + note,
      );
    },
  );
  it('keeps comments, anchors, nested metadata and scalar text verbatim', () => {
    const before = ['public: &base', '  x-apiora-nested: true', '# before', ''].join(eol);
    const after = ['# public', 'copy: *base', 'note: >+', '  x-apiora-needs: {}', '', ''].join(eol);
    const metadata = ['"x-apiora-needs":', '  name: *base', "'x-apiora-tags': {}", ''].join(eol);
    expect(stripApioraStudioExtensionsFromYaml(before + metadata + after)).toBe(before + after);
  });
});

it('preserves public flow entries around adjacent private entries', () => {
  const source =
    '{"x-apiora-a":1,"title":"Catalog","x-apiora-b":2,"x-apiora-c":3,"paths":{},"x-apiora-d":4}';
  expect(stripApioraStudioExtensionsFromYaml(source)).toBe('{"title":"Catalog","paths":{}}');
});

it('preserves the original source if removing metadata would break a public alias', () => {
  const source = 'x-apiora-needs: &shared { name: Catalog }\npublic: *shared\n';
  expect(stripApioraStudioExtensionsFromYaml(source)).toBe(source);
});

describe('Studio metadata key syntax', () => {
  it('removes the trailing comma when the last private flow entry leaves an empty map', () => {
    const result = stripApioraStudioExtensionsFromYaml('{? x-apiora-needs : {},}');
    expect(parse(result)).toEqual({});
    expect(result).not.toContain(',');
  });

  it.each([
    '? x-apiora-needs\n: {}',
    '!!str x-apiora-needs: {}',
    '&private x-apiora-needs: {}',
    '?\r\n  &private !!str "x-apiora-needs"\r\n: {}',
  ])('removes the complete block entry %j', (entry) => {
    const source = entry + '\npaths: {}';
    expect(parse(source)).toEqual({ 'x-apiora-needs': {}, paths: {} });
    const result = stripApioraStudioExtensionsFromYaml(source);
    expect(result).toBe('paths: {}');
    expect(parse(result)).toEqual({ paths: {} });
  });

  it.each([
    '{? x-apiora-needs : {}, paths: {}}',
    '{paths: {}, ? x-apiora-needs : {}}',
    '{!!str x-apiora-needs: {}, &public paths: {}}',
    '{&private x-apiora-needs: {}, ? paths : {}}',
  ])('keeps public flow mapping semantics in %s', (source) => {
    expect(parse(source)).toEqual({ 'x-apiora-needs': {}, paths: {} });
    const result = stripApioraStudioExtensionsFromYaml(source);
    expect(result).not.toContain('x-apiora-');
    expect(result).not.toContain('&private');
    expect(result).not.toContain('!!str');
    expect(parse(result)).toEqual({ paths: {} });
  });

  it.each([
    'x-apiora-needs: &shared paths\n*shared : {}',
    '{x-apiora-needs: &shared paths, *shared : {}}',
    '&shared x-apiora-needs: {}\npublic: *shared',
    'x-apiora-needs: &shared paths\npublic:\n  *shared : {}',
  ])('keeps the original source for a dependent alias in %j', (source) => {
    const result = stripApioraStudioExtensionsFromYaml(source);
    expect(result).toBe(source);
    expect(parse(result)).toEqual(parse(source));
  });
});
