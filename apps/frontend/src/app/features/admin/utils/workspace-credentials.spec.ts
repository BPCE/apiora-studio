import { formatWorkspaceCredentials } from './workspace-credentials';

describe('formatWorkspaceCredentials', () => {
  it('formats workspace, email, and password on separate lines', () => {
    expect(
      formatWorkspaceCredentials({
        workspace: 'Retail Platform',
        email: 'owner@test.com',
        password: 'Secret-123!',
      }),
    ).toBe(
      'workspace: Retail Platform\nemail: owner@test.com\npassword: Secret-123!',
    );
  });
});
