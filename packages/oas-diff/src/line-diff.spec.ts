import { describe, expect, it } from 'vitest';

import { alignLinePairs } from './line-diff';

describe('alignLinePairs', () => {
  it('keeps identical lines as context on both sides', () => {
    const pairs = alignLinePairs('a\nb\nc', 'a\nb\nc');
    expect(pairs).toEqual([
      { left: { number: 1, text: 'a', kind: 'context' }, right: { number: 1, text: 'a', kind: 'context' } },
      { left: { number: 2, text: 'b', kind: 'context' }, right: { number: 2, text: 'b', kind: 'context' } },
      { left: { number: 3, text: 'c', kind: 'context' }, right: { number: 3, text: 'c', kind: 'context' } },
    ]);
  });

  it('aligns a replacement instead of comparing by index', () => {
    const pairs = alignLinePairs('keep\nold\nkeep', 'keep\nnew\nkeep');
    expect(pairs).toEqual([
      { left: { number: 1, text: 'keep', kind: 'context' }, right: { number: 1, text: 'keep', kind: 'context' } },
      { left: { number: 2, text: 'old', kind: 'removed' }, right: { number: 2, text: 'new', kind: 'added' } },
      { left: { number: 3, text: 'keep', kind: 'context' }, right: { number: 3, text: 'keep', kind: 'context' } },
    ]);
  });

  it('inserts a blank cell when a line is only added', () => {
    const pairs = alignLinePairs('a\nc', 'a\nb\nc');
    expect(pairs[1]).toEqual({
      left: { number: null, text: '', kind: 'empty' },
      right: { number: 2, text: 'b', kind: 'added' },
    });
  });
});
