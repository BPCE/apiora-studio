import { describe, expect, it } from 'vitest';

import {
  isProjectLintPending,
  PENDING_PROJECT_LINT_RESPONSE,
  projectLintStatusMessage,
} from './project-lint-display.util';

describe('project lint status', () => {
  it('polls a new generation even when complete historical diagnostics exist', () => {
    expect(
      isProjectLintPending({
        ...PENDING_PROJECT_LINT_RESPONSE,
        lintedAt: '2026-11-01T00:00:00Z',
        status: 'queued',
      }),
    ).toBe(true);
    expect(isProjectLintPending({ ...PENDING_PROJECT_LINT_RESPONSE, status: 'running' })).toBe(
      true,
    );
  });

  it('stops polling degraded and failed generations without requiring a publication', () => {
    expect(isProjectLintPending({ ...PENDING_PROJECT_LINT_RESPONSE, status: 'degraded' })).toBe(
      false,
    );
    expect(isProjectLintPending({ ...PENDING_PROJECT_LINT_RESPONSE, status: 'failed' })).toBe(
      false,
    );
  });
});

describe('project lint status messages', () => {
  it('distinguishes queued, running and failed without suggesting queued work is executing', () => {
    expect(projectLintStatusMessage({ ...PENDING_PROJECT_LINT_RESPONSE, status: 'queued' })).toBe(
      'Analysis queued.',
    );
    expect(projectLintStatusMessage({ ...PENDING_PROJECT_LINT_RESPONSE, status: 'running' })).toBe(
      'Analysis in progress.',
    );
    expect(
      projectLintStatusMessage({ ...PENDING_PROJECT_LINT_RESPONSE, status: 'failed' }),
    ).toContain('analysis failed');
  });

  it('explains that complete historical diagnostics are retained during pending work', () => {
    expect(
      projectLintStatusMessage({
        ...PENDING_PROJECT_LINT_RESPONSE,
        status: 'queued',
        lintedAt: '2026-11-01T00:00:00Z',
      }),
    ).toBe('Analysis queued. Showing the previous complete diagnostics.');
  });
});
