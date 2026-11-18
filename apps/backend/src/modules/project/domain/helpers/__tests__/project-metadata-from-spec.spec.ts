import { parse } from 'yaml';

import {
  buildProjectMetadataPatch,
  buildProjectMetadataPatchFromSpec,
  prepareProjectSpecMetadata,
} from '@modules/project/domain/helpers/project-metadata-from-spec';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';

describe('[UNIT] buildProjectMetadataPatchFromSpec', () => {
  it('maps info.description and info.version to project metadata', () => {
    const project = buildProjectModel({
      description: '',
      documentVersion: '1.0.0',
    });

    expect(
      buildProjectMetadataPatchFromSpec(
        project,
        `openapi: 3.0.3
info:
  title: Demo
  version: 2.1.0
  description: Manages customer payment orders.
paths: {}
`,
      ),
    ).toEqual({
      title: 'Demo',
      slug: 'demo',
      description: 'Manages customer payment orders.',
      documentVersion: '2.1.0',
    });
  });

  it('clears title and document version when info fields are empty', () => {
    const project = buildProjectModel({
      title: 'test',
      slug: 'test',
      documentVersion: '1.0.0',
    });

    expect(
      buildProjectMetadataPatchFromSpec(
        project,
        `openapi: 3.0.3
info:
  title: ""
  version: ""
paths: {}
`,
      ),
    ).toEqual({
      title: '',
      documentVersion: '',
    });
  });

  it('returns an empty patch when metadata is already in sync', () => {
    const project = buildProjectModel({
      description: 'Already synced',
      documentVersion: '1.0.0',
    });

    expect(
      buildProjectMetadataPatchFromSpec(
        project,
        `openapi: 3.0.3
info:
  title: Customer Management API
  version: 1.0.0
  description: Already synced
paths: {}
`,
      ),
    ).toEqual({});
  });
});

describe('prepared metadata', () => {
  const project = buildProjectModel({
    title: 'Existing API',
    slug: 'existing-api',
    documentVersion: '1.0.0',
    description: 'Existing description',
    specVersion: '3.0.3',
  });
  const clearedInfo = { title: '', documentVersion: '', description: '' };
  const cases = [
    {
      name: 'trimmed OpenAPI info',
      content:
        'openapi: 3.0.3\ninfo: {title: Demo, version: 2.0.0, description: " Details "}',
      expected: {
        title: 'Demo',
        slug: 'demo',
        documentVersion: '2.0.0',
        description: 'Details',
      },
    },
    {
      name: 'Swagger version',
      content: 'swagger: "2.0"\ninfo: {title: Demo}',
      expected: {
        ...clearedInfo,
        title: 'Demo',
        slug: 'demo',
        specVersion: '2.0',
      },
    },
    { name: 'empty document', content: '{}', expected: clearedInfo },
    { name: 'null info', content: 'info: null', expected: clearedInfo },
    {
      name: 'non-string fields',
      content: 'info: {version: 12, title: false, description: [x]}',
      expected: clearedInfo,
    },
    {
      name: 'empty strings',
      content: 'info: {title: "", version: "", description: ""}',
      expected: clearedInfo,
    },
    {
      name: 'aliased info',
      content: 'base: &base {title: Alias, version: 1.0.0}\ninfo: *base',
      expected: { title: 'Alias', slug: 'alias', description: '' },
    },
    {
      name: 'unresolved external reference',
      content: 'external: {$ref: "missing.yaml"}',
      expected: clearedInfo,
    },
    { name: 'array root', content: '[]', expected: clearedInfo },
    { name: 'scalar root', content: '42', expected: clearedInfo },
  ];

  it.each(cases)('preserves metadata for $name', ({ content, expected }) => {
    expect(buildProjectMetadataPatchFromSpec(project, content)).toEqual(
      expected,
    );
    expect(
      buildProjectMetadataPatch(
        project,
        prepareProjectSpecMetadata(parse(content)),
      ),
    ).toEqual(expected);
  });

  it('leaves metadata unchanged when YAML cannot be parsed', () => {
    expect(buildProjectMetadataPatchFromSpec(project, 'not: [valid')).toEqual(
      {},
    );
  });

  it('compares prepared fields against the current locked metadata, not an earlier project', () => {
    const prepared = prepareProjectSpecMetadata(
      parse('info: {title: Current, version: 2.0.0, description: Details}'),
    );
    const current = buildProjectModel({
      title: 'Current',
      slug: 'current',
      documentVersion: '2.0.0',
      description: 'Details',
    });
    expect(buildProjectMetadataPatch(current, prepared)).toEqual({});
    expect(
      buildProjectMetadataPatch(
        { ...current, title: 'Changed', description: 'Changed' },
        prepared,
      ),
    ).toMatchObject({ title: 'Current', description: 'Details' });
  });
});
