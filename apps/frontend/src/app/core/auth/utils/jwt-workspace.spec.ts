import { readWorkspaceLabel } from './jwt-workspace';

function encodePayload(payload: object): string {
  return `header.${btoa(JSON.stringify(payload))}.sig`;
}

describe('jwt-workspace', () => {
  it('reads workspace name for display label', () => {
    const token = encodePayload({
      role: 'workspace',
      slug: 'acme-corp',
      name: 'Acme Corp',
    });
    expect(readWorkspaceLabel(token)).toBe('Acme Corp');
  });

  it('returns default label when name is absent', () => {
    const token = encodePayload({ role: 'workspace', slug: 'retail-platform' });
    expect(readWorkspaceLabel(token)).toBe('Workspace');
  });
});
