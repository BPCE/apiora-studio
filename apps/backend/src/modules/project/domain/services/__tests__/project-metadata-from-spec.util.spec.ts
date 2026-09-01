import { describe, expect, it } from '@jest/globals';

import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { buildProjectMetadataPatchFromSpec } from '@modules/project/domain/services/project-metadata-from-spec.util';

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
      description: 'Manages customer payment orders.',
      documentVersion: '2.1.0',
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
  title: Demo
  version: 1.0.0
  description: Already synced
paths: {}
`,
      ),
    ).toEqual({});
  });
});
