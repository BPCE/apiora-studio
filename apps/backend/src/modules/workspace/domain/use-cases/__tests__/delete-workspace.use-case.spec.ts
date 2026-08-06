import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { buildWorkspaceStoragePrefix } from '@common/utils/project-spec-storage-key.util';

import { WorkspaceNotFoundError } from '../../errors/workspace.error';
import { DeleteWorkspaceUseCase } from '../delete-workspace.use-case';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { WorkspacePort } from '../../ports/workspace.port';

describe('[UNIT] DeleteWorkspaceUseCase', () => {
  const workspacePort: MockProxy<WorkspacePort> = mock<WorkspacePort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  let useCase: DeleteWorkspaceUseCase;

  beforeEach(() => {
    mockReset(workspacePort);
    mockReset(storagePort);
    useCase = new DeleteWorkspaceUseCase(workspacePort, storagePort);
  });

  it('deletes the workspace row and its storage tree', async () => {
    workspacePort.deleteById.mockResolvedValue(true);
    storagePort.deletePrefix.mockResolvedValue(undefined);

    await expect(useCase.execute('ws-1')).resolves.toBeUndefined();

    expect(workspacePort.deleteById.mock.calls).toEqual([['ws-1']]);
    expect(storagePort.deletePrefix.mock.calls).toEqual([
      [buildWorkspaceStoragePrefix('ws-1')],
    ]);
  });

  it('throws when the workspace does not exist', async () => {
    workspacePort.deleteById.mockResolvedValue(false);

    await expect(useCase.execute('missing')).rejects.toBeInstanceOf(
      WorkspaceNotFoundError,
    );

    expect(storagePort.deletePrefix.mock.calls).toHaveLength(0);
  });
});
