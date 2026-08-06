import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { buildWorkspaceModel } from '@modules/workspace/domain/models/__fixtures__/workspace-model.fixture';
import { ListWorkspacesUseCase } from '@modules/workspace/domain/use-cases/list-workspaces.use-case';

import type { WorkspacePort } from '@modules/workspace/domain/ports/workspace.port';

describe('[UNIT] ListWorkspacesUseCase - list workspaces', () => {
  let useCase: ListWorkspacesUseCase;
  const workspacePort: MockProxy<WorkspacePort> = mock<WorkspacePort>();

  beforeEach(() => {
    mockReset(workspacePort);
    useCase = new ListWorkspacesUseCase(workspacePort);
  });

  it('lists workspaces from the workspace port', async () => {
    const paginatedResult = {
      items: [buildWorkspaceModel(), buildWorkspaceModel()],
      hasNext: false,
    };
    const page = 1;
    const limit = 20;
    workspacePort.list
      .calledWith(page, limit)
      .mockResolvedValue(paginatedResult);

    const result = await useCase.execute(page, limit);

    expect(result).toEqual(paginatedResult);
  });

  it('forwards custom pagination values to the workspace port', async () => {
    const page = 3;
    const limit = 5;
    const paginatedResult = {
      items: [buildWorkspaceModel()],
      hasNext: true,
    };
    workspacePort.list
      .calledWith(page, limit)
      .mockResolvedValue(paginatedResult);

    const result = await useCase.execute(page, limit);

    expect(result).toEqual(paginatedResult);
  });

  it('returns empty paginated result when no workspace exists', async () => {
    const emptyResult = {
      items: [],
      hasNext: false,
    };
    workspacePort.list.calledWith(1, 20).mockResolvedValue(emptyResult);

    const result = await useCase.execute(1, 20);

    expect(result).toEqual(emptyResult);
  });
});
