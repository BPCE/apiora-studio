import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import {
  ProjectNotFoundError,
  ProjectSlugAlreadyExistsError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { UpdateProjectUseCase } from '@modules/project/domain/use-cases/update-project.use-case';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';

describe('[UNIT] UpdateProjectUseCase - update project metadata', () => {
  let useCase: UpdateProjectUseCase;
  const projectPort: MockProxy<ProjectPort> = mock<ProjectPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();

  beforeEach(() => {
    mockReset(projectPort);
    mockReset(storagePort);
    useCase = new UpdateProjectUseCase(projectPort, storagePort);
  });

  it('updates title, slug, and syncs info.title in spec.yaml', async () => {
    const project = buildProjectModel();
    const updatedProject = buildProjectModel({
      title: 'Payments API',
      slug: 'payments-api',
    });

    projectPort.findById.mockResolvedValue(project);
    projectPort.findBySlug.mockResolvedValue(null);
    projectPort.update.mockResolvedValue(updatedProject);
    storagePort.exists.mockResolvedValue(true);
    storagePort.readText.mockResolvedValue(
      'openapi: 3.0.3\ninfo:\n  title: Customer Management API\n  version: 1.0.0\npaths: {}\n',
    );
    storagePort.writeText.mockResolvedValue(undefined);

    const result = await useCase.execute({
      workspaceId: project.workspaceId,
      projectId: project.id,
      title: 'Payments API',
    });

    expect(projectPort.update.mock.calls[0][2]).toEqual({
      title: 'Payments API',
      slug: 'payments-api',
    });
    expect(storagePort.writeText.mock.calls).toHaveLength(1);
    expect(storagePort.writeText.mock.calls[0][1]).toContain(
      'title: Payments API',
    );
    expect(result).toEqual(updatedProject);
  });

  it('updates currentStep only without touching the spec file', async () => {
    const project = buildProjectModel();
    const updatedProject = buildProjectModel({ currentStep: 'paths' });

    projectPort.findById.mockResolvedValue(project);
    projectPort.update.mockResolvedValue(updatedProject);

    const result = await useCase.execute({
      workspaceId: project.workspaceId,
      projectId: project.id,
      currentStep: 'paths',
    });

    expect(projectPort.update.mock.calls[0][2]).toEqual({
      currentStep: 'paths',
    });
    expect(storagePort.writeText.mock.calls).toHaveLength(0);
    expect(result).toEqual(updatedProject);
  });

  it('throws when the project is not found', async () => {
    projectPort.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        workspaceId: '10bd316d-3ca8-46df-a42b-277216c9a777',
        projectId: '0b1982ec-37d5-44dc-9f15-fc09f29d6c5f',
        title: 'New title',
      }),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
  });

  it('throws when the new slug already exists in the workspace', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);
    projectPort.findBySlug.mockResolvedValue(
      buildProjectModel({ id: 'other-project-id', slug: 'payments-api' }),
    );

    await expect(
      useCase.execute({
        workspaceId: project.workspaceId,
        projectId: project.id,
        title: 'Payments API',
      }),
    ).rejects.toBeInstanceOf(ProjectSlugAlreadyExistsError);

    expect(projectPort.update.mock.calls).toHaveLength(0);
  });

  it('rejects an empty patch payload', async () => {
    await expect(
      useCase.execute({
        workspaceId: '10bd316d-3ca8-46df-a42b-277216c9a777',
        projectId: '0b1982ec-37d5-44dc-9f15-fc09f29d6c5f',
      }),
    ).rejects.toBeInstanceOf(ProjectValidationError);
  });
});
