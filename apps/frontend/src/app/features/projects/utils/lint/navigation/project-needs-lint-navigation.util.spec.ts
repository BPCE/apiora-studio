import { resolveLintNavigationTarget } from './project-lint-navigation.util';
import {
  findFirstIncompleteNeedRowFieldId,
  findFirstInvalidStartedWhatFieldId,
  isNeedsLintDiagnostic,
  resolveNeedsFormFieldId,
} from './project-needs-lint-navigation.util';

describe('project-needs-lint-navigation.util', () => {
  it('detects x-apiora-needs diagnostics', () => {
    expect(
      isNeedsLintDiagnostic({
        path: '#/x-apiora-needs/whos',
        code: 'needs-whos',
        message: 'Whos must be documented',
      }),
    ).toBe(true);
  });

  it('maps whos field from extension path', () => {
    expect(
      resolveNeedsFormFieldId({
        path: '#/x-apiora-needs/whos',
        code: 'needs-whos',
        message: 'Whos must be documented',
      }),
    ).toBe('needs-whos');
  });

  it('maps what-required rule to the first what field when path points at whats array', () => {
    expect(
      resolveNeedsFormFieldId({
        path: '#/x-apiora-needs/whats',
        code: 'apiora-needs-what-required',
        message: 'At least one Use case must describe the need (Use case field filled in).',
      }),
    ).toBe('what-0');
  });

  it('maps what-required rule to indexed what field', () => {
    expect(
      resolveNeedsFormFieldId({
        path: '#/x-apiora-needs/whats/1/what',
        code: 'apiora-needs-what-required',
        message: 'At least one Use case must describe the need (Use case field filled in).',
      }),
    ).toBe('what-1');
  });

  it('maps complete-row rule to the first empty column in the most filled row', () => {
    expect(
      resolveNeedsFormFieldId(
        {
          path: '#/x-apiora-needs/whats',
          code: 'apiora-needs-complete-row-required',
          message:
            'At least one Use case row must have Step, Inputs (source), Outputs (usage), and Goals filled in.',
        },
        [
          {
            what: 'Need description',
            rows: [
              {
                how: 'kjk',
                inputs: 'kjkj',
                outputs: 'kjkj',
                goal: '',
              },
            ],
          },
        ],
      ),
    ).toBe('needs-what-0-row-0-goal');
  });

  it('maps complete-row rule to how when every row is empty', () => {
    expect(
      resolveNeedsFormFieldId(
        {
          path: '#/x-apiora-needs/whats',
          code: 'apiora-needs-complete-row-required',
          message:
            'At least one Use case row must have Step, Inputs (source), Outputs (usage), and Goals filled in.',
        },
        [{ what: '', rows: [{ how: '', inputs: '', outputs: '', goal: '' }] }],
      ),
    ).toBe('needs-what-0-row-0-how');
  });

  it('findFirstIncompleteNeedRowFieldId prefers the row with the most filled columns', () => {
    expect(
      findFirstIncompleteNeedRowFieldId([
        {
          what: 'Need',
          rows: [
            { how: '', inputs: '', outputs: '', goal: '' },
            { how: 'step', inputs: 'source', outputs: '', goal: '' },
          ],
        },
      ]),
    ).toBe('needs-what-0-row-1-outputs');
  });

  it('maps whats-item-valid rule to empty what when a started block has row content', () => {
    expect(
      resolveNeedsFormFieldId(
        {
          path: '#/x-apiora-needs/whats/1',
          code: 'apiora-needs-whats-item-valid',
          message:
            'Each started Use case must have its description filled and at least one complete row.',
        },
        [
          {
            what: 'Complete need',
            rows: [{ how: 'step', inputs: 'source', outputs: 'usage', goal: 'goal' }],
          },
          {
            what: '',
            rows: [{ how: 'partial', inputs: '', outputs: '', goal: '' }],
          },
        ],
      ),
    ).toBe('what-1');
  });

  it('findFirstInvalidStartedWhatFieldId prefers empty what over incomplete row', () => {
    expect(
      findFirstInvalidStartedWhatFieldId([
        {
          what: '',
          rows: [{ how: 'partial', inputs: '', outputs: '', goal: '' }],
        },
      ]),
    ).toBe('what-0');
  });

  it('maps what and row fields from extension path', () => {
    expect(
      resolveNeedsFormFieldId({
        path: '#/x-apiora-needs/whats/1/what',
        code: 'needs-what',
        message: 'What is required',
      }),
    ).toBe('what-1');

    expect(
      resolveNeedsFormFieldId({
        path: '#/x-apiora-needs/whats/0/rows/2/how',
        code: 'needs-how',
        message: 'How is required',
      }),
    ).toBe('needs-what-0-row-2-how');
  });
});

describe('resolveLintNavigationTarget needs', () => {
  it('routes needs extension issues to the needs step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/x-apiora-needs/whos',
        code: 'needs-whos',
        message: 'Whos must be documented',
      }),
    ).toEqual({ step: 'needs', fieldId: 'needs-whos' });
  });
});
