import { describe, expect, it } from 'vitest';

import { formatDiffValue } from './format-diff-value.util';

describe('formatDiffValue', () => {
  it('returns strings as-is and JSON for objects', () => {
    expect(formatDiffValue('1.0.0')).toBe('1.0.0');
    expect(formatDiffValue({ description: 'ok' })).toBe('{"description":"ok"}');
    expect(formatDiffValue(undefined)).toBe('');
  });
});
