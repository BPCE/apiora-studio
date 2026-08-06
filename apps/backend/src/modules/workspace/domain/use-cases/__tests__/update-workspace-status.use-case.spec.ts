import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { WorkspaceNotFoundError } from '../../errors/workspace.error';
import { buildWorkspaceModel } from '../../models/__fixtures__/workspace-model.fixture';
import { UpdateWorkspaceStatusUseCase } from '../update-workspace-status.use-case';

import type { WorkspacePort } from '../../ports/workspace.port';

describe('[UNIT] UpdateWorkspaceStatusUseCase', () => {
  const workspacePort: MockProxy<WorkspacePort> = mock<WorkspacePort>();
  let useCase: UpdateWorkspaceStatusUseCase;

  beforeEach(() => {
    mockReset(workspacePort);
    useCase = new UpdateWorkspaceStatusUseCase(workspacePort);
  });

  it('updates the workspace status', async () => {
    const workspace = buildWorkspaceModel({ id: 'ws-1', status: 'active' });
    const archived = buildWorkspaceModel({ id: 'ws-1', status: 'archived' });

    workspacePort.findById.calledWith('ws-1').mockResolvedValue(workspace);
    workspacePort.updateStatus
      .calledWith('ws-1', 'archived')
      .mockResolvedValue(archived);

    const result = await useCase.execute({
      workspaceId: 'ws-1',
      status: 'archived',
    });

    expect(result).toEqual(archived);
  });

  it('throws when the workspace does not exist', async () => {
    workspacePort.findById.calledWith('missing').mockResolvedValue(null);

    await expect(
      useCase.execute({ workspaceId: 'missing', status: 'archived' }),
    ).rejects.toBeInstanceOf(WorkspaceNotFoundError);

    expect(workspacePort.updateStatus.mock.calls).toHaveLength(0);
  });
});
