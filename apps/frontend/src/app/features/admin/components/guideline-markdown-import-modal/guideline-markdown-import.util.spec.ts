import { describe, expect, it } from 'vitest';

import {
  isMarkdownImportFileName,
  normalizeMarkdownImportContent,
  titleFromMarkdownFileName,
} from './guideline-markdown-import.util';

describe('guideline-markdown-import.util', () => {
  it('accepts markdown extensions only', () => {
    expect(isMarkdownImportFileName('policy.md')).toBe(true);
    expect(isMarkdownImportFileName('policy.markdown')).toBe(true);
    expect(isMarkdownImportFileName('policy.MD')).toBe(true);
    expect(isMarkdownImportFileName('policy.txt')).toBe(false);
    expect(isMarkdownImportFileName('policy.yaml')).toBe(false);
  });

  it('strips BOM and normalizes newlines', () => {
    expect(normalizeMarkdownImportContent('\uFEFF# Title\r\n\r\nbody')).toBe('# Title\n\nbody');
  });

  it('derives a title from the file name', () => {
    expect(titleFromMarkdownFileName('idempotency-policy.md')).toBe('idempotency policy');
    expect(titleFromMarkdownFileName('API_Versioning.markdown')).toBe('API Versioning');
  });
});
