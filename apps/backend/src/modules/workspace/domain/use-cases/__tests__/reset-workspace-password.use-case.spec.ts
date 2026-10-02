import { mock, mockReset } from 'jest-mock-extended';

import type { PasswordHasherPort } from '@shared/ports/password-hasher.port';
import type { MockProxy } from 'jest-mock-extended';

import { WorkspaceNotFoundError } from '../../errors/workspace.error';
import { buildWorkspaceModel } from '../../models/__fixtures__/workspace-model.fixture';
import { ResetWorkspacePasswordUseCase } from '../reset-workspace-password.use-case';

import type { WorkspacePort } from '../../ports/workspace.port';

describe('[UNIT] ResetWorkspacePasswordUseCase', () => {
  const workspacePort: MockProxy<WorkspacePort> = mock<WorkspacePort>();
  const passwordHasher: MockProxy<PasswordHasherPort> =
    mock<PasswordHasherPort>();
  let useCase: ResetWorkspacePasswordUseCase;

  beforeEach(() => {
    mockReset(workspacePort);
    mockReset(passwordHasher);
    useCase = new ResetWorkspacePasswordUseCase(workspacePort, passwordHasher);
  });

  it('hashes the new password and updates the workspace', async () => {
    const workspace = buildWorkspaceModel({ id: 'ws-1' });
    const hashed = 'hashed-password';

    workspacePort.findById.calledWith('ws-1').mockResolvedValue(workspace);
    passwordHasher.hash.calledWith('new-password').mockResolvedValue(hashed);
    workspacePort.updatePasswordHash
      .calledWith('ws-1', hashed)
      .mockResolvedValue(true);

    await useCase.execute({ workspaceId: 'ws-1', password: 'new-password' });

    expect(passwordHasher.hash.mock.calls).toEqual([['new-password']]);
    expect(workspacePort.updatePasswordHash.mock.calls).toEqual([
      ['ws-1', hashed],
    ]);
  });

  it('throws when the workspace does not exist', async () => {
    workspacePort.findById.calledWith('missing').mockResolvedValue(null);

    await expect(
      useCase.execute({ workspaceId: 'missing', password: 'new-password' }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);

    expect(passwordHasher.hash.mock.calls).toHaveLength(0);
    expect(workspacePort.updatePasswordHash.mock.calls).toHaveLength(0);
  });

  it('throws when the password update fails', async () => {
    const workspace = buildWorkspaceModel({ id: 'ws-1' });

    workspacePort.findById.calledWith('ws-1').mockResolvedValue(workspace);
    passwordHasher.hash.mockResolvedValue('hashed');
    workspacePort.updatePasswordHash.mockResolvedValue(false);

    await expect(
      useCase.execute({ workspaceId: 'ws-1', password: 'new-password' }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);
  });
});
