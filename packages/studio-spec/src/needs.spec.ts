import { describe, expect, it } from 'vitest';

import { buildOpenApiSpecYaml, createEmptyOpenApiInfoForm } from './info';
import {
  APIORA_NEEDS_EXTENSION_KEY,
  createEmptyOpenApiNeedsForm,
  needsHasContent,
  parseNeedsFromOpenApiYaml,
  serializeNeedsForExtension,
} from './needs';

describe('openapi-spec-needs.util', () => {
  it('returns an empty needs form when extension is missing', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`;

    const needs = parseNeedsFromOpenApiYaml(yaml);
    expect(needs.apioraNeedsVersion).toBe(1);
    expect(needs.whats).toHaveLength(1);
    expect(needs.whats[0]?.rows).toHaveLength(1);
  });

  it('parses x-apiora-needs from yaml', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
${APIORA_NEEDS_EXTENSION_KEY}:
  apioraNeedsVersion: 1
  whos: ESG teams
  whosUsers: true
  whats:
    - what: Read risk data
      rows:
        - how: GET endpoint
          inputs: counterparty id
          outputs: risk score
          goal: inform decisions
paths: {}
`;

    expect(parseNeedsFromOpenApiYaml(yaml)).toMatchObject({
      whos: 'ESG teams',
      whosUsers: true,
      whats: [
        {
          what: 'Read risk data',
          rows: [
            {
              how: 'GET endpoint',
              inputs: 'counterparty id',
              outputs: 'risk score',
              goal: 'inform decisions',
            },
          ],
        },
      ],
    });
  });

  it('serializes explicit empty needs', () => {
    const payload = serializeNeedsForExtension(createEmptyOpenApiNeedsForm());
    expect(payload).toEqual({
      apioraNeedsVersion: 1,
      whos: '',
      whosUsers: false,
      whosApplications: false,
      whats: [
        {
          what: '',
          rows: [{ how: '', inputs: '', outputs: '', goal: '' }],
        },
      ],
    });
    expect(needsHasContent(createEmptyOpenApiNeedsForm())).toBe(false);
  });

  it('parses an explicit empty whats array', () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
${APIORA_NEEDS_EXTENSION_KEY}:
  apioraNeedsVersion: 1
  whos: ''
  whosUsers: false
  whosApplications: false
  whats: []
paths: {}
`;

    expect(parseNeedsFromOpenApiYaml(yaml).whats).toEqual([]);
  });

  it('merges needs into exported OpenAPI yaml', () => {
    const needs = createEmptyOpenApiNeedsForm();
    needs.whos = 'Partners';
    needs.whats[0]!.what = 'Share reports';

    const yaml = buildOpenApiSpecYaml(
      {
        ...createEmptyOpenApiInfoForm(),
        title: 'Reports API',
        version: '1.0.0',
      },
      '3.0.3',
      { paths: {}, components: { schemas: {} } },
      needs,
    );

    expect(yaml).toContain(`${APIORA_NEEDS_EXTENSION_KEY}:`);
    expect(yaml).toContain('whos: Partners');
    expect(yaml).toContain('Share reports');
  });

  it('roundtrips a deleted last use case as an empty whats list', () => {
    const needs = createEmptyOpenApiNeedsForm();
    needs.whats = [];

    const yaml = buildOpenApiSpecYaml(
      {
        ...createEmptyOpenApiInfoForm(),
        title: 'Reports API',
        version: '1.0.0',
      },
      '3.0.3',
      { paths: {}, components: { schemas: {} } },
      needs,
    );

    expect(parseNeedsFromOpenApiYaml(yaml).whats).toEqual([]);
    expect(yaml).toContain('whats: []');
  });
});
