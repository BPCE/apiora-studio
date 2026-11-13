import { describe, expect, it } from 'vitest';

import {
  formatLintAbsoluteAt,
  formatLintDurationMs,
  formatLintRelativeAgo,
  formatLintRunMeta,
  formatLintRunMetaTitle,
} from './project-lint-run-meta.util';

describe('project-lint-run-meta.util', () => {
  it('formats short durations with one decimal second', () => {
    expect(formatLintDurationMs(420)).toBe('0.4s');
    expect(formatLintDurationMs(4_200)).toBe('4.2s');
    expect(formatLintDurationMs(12_400)).toBe('12s');
    expect(formatLintDurationMs(65_000)).toBe('1 min 5s');
    expect(formatLintDurationMs(120_000)).toBe('2 min');
  });

  it('formats minute-granularity relative timestamps', () => {
    const now = Date.parse('2026-11-13T10:05:00Z');

    expect(formatLintRelativeAgo('2026-11-13T10:04:40Z', now)).toBe('just now');
    expect(formatLintRelativeAgo('2026-11-13T10:04:00Z', now)).toBe('1 minute ago');
    expect(formatLintRelativeAgo('2026-11-13T09:50:00Z', now)).toBe('15 minutes ago');
    expect(formatLintRelativeAgo('2026-11-13T09:05:00Z', now)).toBe('1 hour ago');
    expect(formatLintRelativeAgo('2026-11-13T07:05:00Z', now)).toBe('3 hours ago');
  });

  it('builds the panel meta line and title', () => {
    const now = Date.parse('2026-11-13T10:05:00Z');
    const lintedAt = '2026-11-13T10:04:00Z';

    expect(
      formatLintRunMeta({
        lintedAt,
        durationMs: 4_200,
        nowMs: now,
      }),
    ).toBe('Linted 1 minute ago · took 4.2s');

    expect(
      formatLintRunMeta({
        lintedAt: '2026-11-13T10:04:50Z',
        durationMs: null,
        nowMs: now,
      }),
    ).toBe('Linted just now');

    expect(formatLintAbsoluteAt(lintedAt)).toMatch(/2026|11|13/);
    expect(
      formatLintRunMetaTitle({
        lintedAt,
        durationMs: 4_200,
      }),
    ).toContain('runtime 4.2s');
  });
});
