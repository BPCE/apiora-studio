import { afterEach, describe, expect, it } from 'vitest';

import { readOasEditDraft, writeOasEditDraft } from './oas-edit-draft.storage';

describe('oas-edit-draft storage', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('round-trips a draft', () => {
    writeOasEditDraft('openapi: 3.0.3\n');
    expect(readOasEditDraft()).toBe('openapi: 3.0.3\n');
  });

  it('returns an empty string when nothing is stored', () => {
    expect(readOasEditDraft()).toBe('');
  });
});
