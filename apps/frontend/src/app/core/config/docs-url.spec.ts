import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PUBLIC_DOCS_URL,
  isLocalDocsUrl,
  resolveDocsHref,
  resolveDocsUrl,
} from './docs-url';

describe('docs-url', () => {
  it('treats loopback hosts as local docs', () => {
    expect(isLocalDocsUrl('http://localhost:3001')).toBe(true);
    expect(isLocalDocsUrl('http://127.0.0.1:3001')).toBe(true);
    expect(isLocalDocsUrl('https://docs.apiora.studio')).toBe(false);
    expect(isLocalDocsUrl('https://api.xxx.intrabpce.fr')).toBe(false);
  });

  it('falls back when the configured URL is missing', () => {
    expect(resolveDocsUrl(undefined, DEFAULT_PUBLIC_DOCS_URL)).toBe(
      DEFAULT_PUBLIC_DOCS_URL,
    );
    expect(resolveDocsUrl('  ', DEFAULT_PUBLIC_DOCS_URL)).toBe(
      DEFAULT_PUBLIC_DOCS_URL,
    );
    expect(resolveDocsUrl('https://api.xxx.intrabpce.fr')).toBe(
      'https://api.xxx.intrabpce.fr',
    );
  });

  it('keeps the in-app helper for local docs and the raw URL otherwise', () => {
    expect(resolveDocsHref('http://localhost:3001')).toBe('/docs');
    expect(resolveDocsHref('https://docs.apiora.studio')).toBe(
      'https://docs.apiora.studio',
    );
  });
});
