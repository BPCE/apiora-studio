import { describe, expect, it } from 'vitest';

import { parseOpenApiInfoFieldsFromYaml } from './parse-info-fields';

describe('parseOpenApiInfoFieldsFromYaml', () => {
  it('reads info description and version', () => {
    expect(
      parseOpenApiInfoFieldsFromYaml(`openapi: 3.0.3
info:
  title: Demo
  version: 2.1.0
  description: to va à l'ecole
paths: {}
`),
    ).toEqual({
      title: 'Demo',
      version: '2.1.0',
      description: "to va à l'ecole",
    });
  });

  it('returns empty description when info.description is missing', () => {
    expect(
      parseOpenApiInfoFieldsFromYaml(`openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`),
    ).toEqual({
      title: 'Demo',
      version: '1.0.0',
      description: '',
    });
  });
});
