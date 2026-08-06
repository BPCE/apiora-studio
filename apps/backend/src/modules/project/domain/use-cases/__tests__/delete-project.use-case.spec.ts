import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { buildProjectStoragePrefix } from '@common/utils/project-spec-storage-key.util';
import { ProjectNotFoundError } from '@modules/project/domain/errors/project.error';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { DeleteProjectUseCase } from '@modules/project/domain/use-cases/delete-project.use-case';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';

describe('[UNIT] DeleteProjectUseCase - delete project', () => {
  let useCase: DeleteProjectUseCase;
  const projectPort: MockProxy<ProjectPort> = mock<ProjectPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();

  beforeEach(() => {
    mockReset(projectPort);
    mockReset(storagePort);
    useCase = new DeleteProjectUseCase(projectPort, storagePort);
  });

  it('deletes a project and its storage directory from the current workspace', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);
    projectPort.delete.mockResolvedValue(true);
    storagePort.deletePrefix.mockResolvedValue(undefined);

    await expect(
      useCase.execute(project.workspaceId, project.id),
    ).resolves.toBeUndefined();

    expect(projectPort.delete.mock.calls).toEqual([
      [project.workspaceId, project.id],
    ]);
    expect(storagePort.deletePrefix.mock.calls).toEqual([
      [buildProjectStoragePrefix(project.workspaceId, project.id)],
    ]);
  });

  it('throws when the project does not exist in the workspace', async () => {
    projectPort.findById.mockResolvedValue(null);

    await expect(
      useCase.execute(
        '10bd316d-3ca8-46df-a42b-277216c9a777',
        '0b1982ec-37d5-44dc-9f15-fc09f29d6c5f',
      ),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);

    expect(projectPort.delete.mock.calls).toHaveLength(0);
    expect(storagePort.deletePrefix.mock.calls).toHaveLength(0);
  });
});
