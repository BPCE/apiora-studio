import {
  detectSpecIdentity,
  parseOpenApiInfoFieldsFromYaml,
} from '@apiora/oas-parser';
import { parse } from 'yaml';

import { slugify } from '@common/utils/slugify.util';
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
  const project = buildProjectModel();
  const contents = [
    'openapi: 3.0.3\ninfo: {title: Demo, version: 2.0.0, description: " Details "}',
    'swagger: "2.0"\ninfo: {title: Demo}',
    '{}',
    'info: null',
    'info: {version: 12, title: false, description: [x]}',
    'info: {title: "", version: "", description: ""}',
    'base: &base {title: Alias, version: 1.0.0}\ninfo: *base',
    'external: {$ref: "missing.yaml"}',
    '[]',
    '42',
    'not: [valid',
  ];

  it.each(contents)(
    'matches the previous two-pass metadata for %j',
    (content) => {
      let parsed: unknown;
      try {
        parsed = parse(content);
      } catch {
        expect(buildProjectMetadataPatchFromSpec(project, content)).toEqual({});
        return;
      }
      const info = parseOpenApiInfoFieldsFromYaml(content);
      const expected: Record<string, unknown> = {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const version = detectSpecIdentity(
          parsed as Record<string, unknown>,
        ).version;
        if (version && version !== project.specVersion)
          expected.specVersion = version;
      }
      if (info.description !== project.description)
        expected.description = info.description;
      if ((info.version ?? '') !== project.documentVersion)
        expected.documentVersion = info.version ?? '';
      const nextTitle = info.title ?? '';
      if (nextTitle !== project.title) {
        expected.title = nextTitle;
        if (nextTitle) {
          const slug = slugify(nextTitle);
          if (slug && slug !== project.slug) expected.slug = slug;
        }
      }
      const actual = buildProjectMetadataPatchFromSpec(project, content);
      expect(actual).toEqual(expected);
      expect(
        buildProjectMetadataPatch(project, prepareProjectSpecMetadata(parsed)),
      ).toEqual(actual);
    },
  );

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
