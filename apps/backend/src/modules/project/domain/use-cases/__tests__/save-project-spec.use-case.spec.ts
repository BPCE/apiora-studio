import { mock, mockReset } from 'jest-mock-extended';

import type { StoragePort } from '@shared/ports/storage.port';
import type { MockProxy } from 'jest-mock-extended';

import {
  ProjectNotFoundError,
  ProjectSlugAlreadyExistsError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { SaveProjectSpecUseCase } from '@modules/project/domain/use-cases/save-project-spec.use-case';

import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';
import type { ProjectLintSchedulerService } from '@modules/project/domain/services/project-lint-scheduler.service';

const VALID_SPEC = `openapi: 3.0.3
info:
  title: Customer Management API
  version: 1.0.0
paths: {}
`;

describe('[UNIT] SaveProjectSpecUseCase - save project spec', () => {
  let useCase: SaveProjectSpecUseCase;
  const projectPort: MockProxy<ProjectPort> = mock<ProjectPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  const projectLintPort: MockProxy<ProjectLintPort> = mock<ProjectLintPort>();
  const projectLintScheduler: MockProxy<ProjectLintSchedulerService> =
    mock<ProjectLintSchedulerService>();

  beforeEach(() => {
    mockReset(projectPort);
    mockReset(storagePort);
    mockReset(projectLintPort);
    mockReset(projectLintScheduler);
    projectLintPort.markPending.mockResolvedValue({
      projectId: 'project-id',
      lintedAt: new Date(0),
      hasErrors: false,
      summary: { error: 0, warn: 0, info: 0, hint: 0 },
      diagnostics: [],
      rulesetId: null,
    });
    projectPort.findByIdentity.mockResolvedValue(null);
    useCase = new SaveProjectSpecUseCase(
      projectPort,
      storagePort,
      projectLintPort,
      projectLintScheduler,
    );
  });

  it('writes valid YAML to storage and returns the saved spec', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);
    storagePort.writeText.mockResolvedValue(undefined);

    const result = await useCase.execute({
      workspaceId: project.workspaceId,
      projectId: project.id,
      content: VALID_SPEC,
    });

    expect(storagePort.writeText.mock.calls).toHaveLength(1);
    expect(storagePort.writeText.mock.calls[0][1]).toBe(VALID_SPEC);
    expect(projectPort.update.mock.calls).toHaveLength(0);
    expect(projectLintPort.markPending.mock.calls).toEqual([[project.id]]);
    expect(projectLintScheduler.schedule.mock.calls).toEqual([
      [project.workspaceId, project.id],
    ]);
    expect(result).toEqual({ format: 'yaml', content: VALID_SPEC });
  });

  it('updates project specVersion when the YAML dialect changes', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);
    projectPort.update.mockResolvedValue({ ...project, specVersion: '2.0' });
    storagePort.writeText.mockResolvedValue(undefined);

    await useCase.execute({
      workspaceId: project.workspaceId,
      projectId: project.id,
      content: `swagger: "2.0"
info:
  title: Legacy
  version: 1.0.0
paths: {}
`,
    });

    expect(projectPort.update.mock.calls).toEqual([
      [
        project.workspaceId,
        project.id,
        { specVersion: '2.0', title: 'Legacy', slug: 'legacy' },
      ],
    ]);
  });

  it('syncs info.description and info.version to project metadata on save', async () => {
    const project = buildProjectModel({
      description: '',
      documentVersion: '1.0.0',
    });
    projectPort.findById.mockResolvedValue(project);
    projectPort.update.mockResolvedValue({
      ...project,
      description: 'Manages customer payment orders.',
      documentVersion: '2.1.0',
    });
    storagePort.writeText.mockResolvedValue(undefined);

    await useCase.execute({
      workspaceId: project.workspaceId,
      projectId: project.id,
      content: `openapi: 3.0.3
info:
  title: Payments API
  version: 2.1.0
  description: Manages customer payment orders.
paths: {}
`,
    });

    expect(projectPort.update.mock.calls).toEqual([
      [
        project.workspaceId,
        project.id,
        {
          title: 'Payments API',
          slug: 'payments-api',
          description: 'Manages customer payment orders.',
          documentVersion: '2.1.0',
        },
      ],
    ]);
  });

  it('syncs empty info.title and info.version to project metadata on save', async () => {
    const project = buildProjectModel({
      title: 'test',
      slug: 'test',
      documentVersion: '1.0.0',
    });
    projectPort.findById.mockResolvedValue(project);
    projectPort.update.mockResolvedValue({
      ...project,
      title: '',
      documentVersion: '',
    });
    storagePort.writeText.mockResolvedValue(undefined);

    await useCase.execute({
      workspaceId: project.workspaceId,
      projectId: project.id,
      content: `openapi: 3.0.3
info:
  title: ""
  version: ""
paths: {}
`,
    });

    expect(projectPort.update.mock.calls).toEqual([
      [
        project.workspaceId,
        project.id,
        {
          title: '',
          documentVersion: '',
        },
      ],
    ]);
  });

  it('rejects a spec whose identity collides with another project', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);
    projectPort.findByIdentity.mockResolvedValue(
      buildProjectModel({ id: 'other-project-id' }),
    );

    await expect(
      useCase.execute({
        workspaceId: project.workspaceId,
        projectId: project.id,
        content: `openapi: 3.0.3
info:
  title: Payments API
  version: 2.1.0
paths: {}
`,
      }),
    ).rejects.toBeInstanceOf(ProjectSlugAlreadyExistsError);

    expect(storagePort.writeText.mock.calls).toHaveLength(0);
  });

  it('throws when the project does not exist', async () => {
    projectPort.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        workspaceId: '10bd316d-3ca8-46df-a42b-277216c9a777',
        projectId: '0b1982ec-37d5-44dc-9f15-fc09f29d6c5f',
        content: VALID_SPEC,
      }),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);

    expect(storagePort.writeText.mock.calls).toHaveLength(0);
  });

  it('rejects invalid YAML', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);

    await expect(
      useCase.execute({
        workspaceId: project.workspaceId,
        projectId: project.id,
        content: 'openapi: 3.0.3\ninfo: [',
      }),
    ).rejects.toBeInstanceOf(ProjectValidationError);

    expect(storagePort.writeText.mock.calls).toHaveLength(0);
  });

  it('rejects empty content', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);

    await expect(
      useCase.execute({
        workspaceId: project.workspaceId,
        projectId: project.id,
        content: '   ',
      }),
    ).rejects.toBeInstanceOf(ProjectValidationError);
  });
});
