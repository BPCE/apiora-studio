import { describe, expect, it } from 'vitest';

import {
  isLargeOpenApiImport,
  LARGE_OPENAPI_IMPORT_CHARS,
} from './openapi-import-size.util';

describe('isLargeOpenApiImport', () => {
  it('returns false for small specs', () => {
    expect(isLargeOpenApiImport('openapi: 3.0.3\n')).toBe(false);
  });

  it('returns true at the large-spec threshold', () => {
    expect(isLargeOpenApiImport('x'.repeat(LARGE_OPENAPI_IMPORT_CHARS))).toBe(true);
  });
});
