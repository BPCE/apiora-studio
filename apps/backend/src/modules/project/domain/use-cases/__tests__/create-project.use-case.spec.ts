import { mock, mockReset } from 'jest-mock-extended';

import type { StoragePort } from '@shared/ports/storage.port';
import type { MockProxy } from 'jest-mock-extended';

import { slugify } from '@common/utils/slugify.util';
import {
  ProjectSlugAlreadyExistsError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { buildCreateProjectModel } from '@modules/project/domain/models/__fixtures__/create-project-model.fixture';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { CreateProjectUseCase } from '@modules/project/domain/use-cases/create-project.use-case';

import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintSchedulerService } from '@modules/project/domain/services/project-lint-scheduler.service';

describe('[UNIT] CreateProjectUseCase - create project', () => {
  let useCase: CreateProjectUseCase;
  const projectPort: MockProxy<ProjectPort> = mock<ProjectPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  const projectLintScheduler: MockProxy<ProjectLintSchedulerService> =
    mock<ProjectLintSchedulerService>();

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

    projectPort.findByIdentity
      .calledWith(model.workspaceId, slug, model.specVersion, '1.0.0')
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

  it('throws when the same name, spec version, and document version already exist', async () => {
    const model = buildCreateProjectModel();
    const slug = slugify(model.title);
    projectPort.findByIdentity
      .calledWith(model.workspaceId, slug, model.specVersion, '1.0.0')
      .mockResolvedValue(buildProjectModel({ slug }));

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ProjectSlugAlreadyExistsError,
    );
    expect(projectPort.create.mock.calls).toHaveLength(0);
    expect(storagePort.writeText.mock.calls).toHaveLength(0);
  });

  it('allows the same name when the spec version or document version differs', async () => {
    const model = buildCreateProjectModel({
      title: 'Customer Management API',
      specVersion: '3.0.3',
    });
    const slug = slugify(model.title);
    const createdProject = buildProjectModel({
      workspaceId: model.workspaceId,
      title: model.title,
      slug,
      specVersion: '3.0.3',
      documentVersion: '1.0.0',
    });

    projectPort.findByIdentity.mockResolvedValue(null);
    projectPort.create.mockResolvedValue(createdProject);
    storagePort.writeText.mockResolvedValue(undefined);

    await expect(useCase.execute(model)).resolves.toEqual(createdProject);
    expect(projectPort.findByIdentity.mock.calls[0]).toEqual([
      model.workspaceId,
      slug,
      '3.0.3',
      '1.0.0',
    ]);
  });

  it('rejects project types that are modeled but not creatable yet', async () => {
    const model = buildCreateProjectModel({ projectType: 'asyncapi' });

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      ProjectValidationError,
    );
    expect(projectPort.findByIdentity.mock.calls).toHaveLength(0);
    expect(projectPort.create.mock.calls).toHaveLength(0);
  });

  it('creates an OpenAPI 3.1 project', async () => {
    const model = buildCreateProjectModel({
      title: 'Orders 3.1',
      specVersion: '3.1.0',
    });
    const slug = slugify(model.title);
    const createdProject = buildProjectModel({
      workspaceId: model.workspaceId,
      title: model.title,
      slug,
      specVersion: '3.1.0',
    });

    projectPort.findByIdentity.mockResolvedValue(null);
    projectPort.create.mockResolvedValue(createdProject);
    storagePort.writeText.mockResolvedValue(undefined);

    const result = await useCase.execute(model);

    expect(result).toEqual(createdProject);
    const [, yamlContent] = storagePort.writeText.mock.calls[0];
    expect(yamlContent).toContain('openapi: 3.1.0');
  });
});
