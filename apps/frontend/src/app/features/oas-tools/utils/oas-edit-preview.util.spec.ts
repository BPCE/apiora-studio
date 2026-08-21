import { describe, expect, it } from 'vitest';

import { buildOasEditPreview } from './oas-edit-preview.util';

describe('buildOasEditPreview', () => {
  it('returns a placeholder document when the editor is empty', () => {
    const preview = buildOasEditPreview('  ');
    expect(preview.parseError).toBeNull();
    expect(preview.spec.info['title']).toBe('Empty spec');
  });

  it('returns a placeholder when YAML cannot be parsed', () => {
    const preview = buildOasEditPreview('openapi: [unclosed');
    expect(preview.parseError).toMatch(/Invalid YAML/i);
    expect(preview.spec.info['title']).toBe('Invalid OpenAPI document');
  });

  it('returns the parsed document when YAML is valid', () => {
    const preview = buildOasEditPreview(
      'openapi: 3.0.3\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n',
    );
    expect(preview.parseError).toBeNull();
    expect(preview.spec.info['title']).toBe('Demo');
  });
});
