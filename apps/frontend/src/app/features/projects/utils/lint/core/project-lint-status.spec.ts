import { isProjectLintPending, PENDING_PROJECT_LINT_RESPONSE } from './project-lint-display.util';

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
