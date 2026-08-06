import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { slugify } from '@common/utils/slugify.util';
import {
  ProjectSlugAlreadyExistsError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { buildCreateProjectModel } from '@modules/project/domain/models/__fixtures__/create-project-model.fixture';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { CreateProjectUseCase } from '@modules/project/domain/use-cases/create-project.use-case';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintScheduler } from '@modules/project/domain/services/project-lint.scheduler';

describe('[UNIT] CreateProjectUseCase - create project', () => {
  let useCase: CreateProjectUseCase;
  const projectPort: MockProxy<ProjectPort> = mock<ProjectPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  const projectLintScheduler: MockProxy<ProjectLintScheduler> =
    mock<ProjectLintScheduler>();

  beforeEach(() => {
    mockReset(projectPort);
    mockReset(storagePort);
    mockReset(projectLintScheduler);
    useCase = new CreateProjectUseCase(
      projectPort,
      storagePort,
      projectLintScheduler,
    );
  });

  it('creates a REST project and writes the initial spec.yaml file', async () => {
    const model = buildCreateProjectModel({
      title: 'Customer Management API',
    });
    const slug = slugify(model.title);
    const createdProject = buildProjectModel({
      workspaceId: model.workspaceId,
      title: model.title,
      slug,
    });

    projectPort.findBySlug
      .calledWith(model.workspaceId, slug)
      .mockResolvedValue(null);
    projectPort.create.mockResolvedValue(createdProject);
    storagePort.writeText.mockResolvedValue(undefined);

    const result = await useCase.execute(model);

    expect(projectPort.create.mock.calls).toHaveLength(1);
    expect(storagePort.writeText.mock.calls).toHaveLength(1);
    const [storageKey, yamlContent] = storagePort.writeText.mock.calls[0];
    expect(storageKey).toContain(createdProject.workspaceId);
    expect(storageKey).toContain(createdProject.id);
    expect(storageKey).toMatch(/spec\.yaml$/);
    expect(yamlContent).toContain('openapi: 3.0.3');
    expect(yamlContent).toContain('title: Customer Management API');
    expect(projectLintScheduler.schedule.mock.calls).toEqual([
      [createdProject.workspaceId, createdProject.id],
    ]);
    expect(result).toEqual(createdProject);
  });

  it('throws when the project slug already exists in the workspace', async () => {
    const model = buildCreateProjectModel();
    const slug = slugify(model.title);
    projectPort.findBySlug
      .calledWith(model.workspaceId, slug)
      .mockResolvedValue(buildProjectModel({ slug }));

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ProjectSlugAlreadyExistsError,
    );
    expect(projectPort.create.mock.calls).toHaveLength(0);
    expect(storagePort.writeText.mock.calls).toHaveLength(0);
  });

  it('rejects project types that are modeled but not creatable yet', async () => {
    const model = buildCreateProjectModel({ projectType: 'asyncapi' });

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ProjectValidationError,
    );
    expect(projectPort.findBySlug.mock.calls).toHaveLength(0);
    expect(projectPort.create.mock.calls).toHaveLength(0);
  });
});
