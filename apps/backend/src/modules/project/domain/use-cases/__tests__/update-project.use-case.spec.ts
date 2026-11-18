/* eslint-disable @typescript-eslint/unbound-method -- Assertions inspect jest-mock-extended spies, without invoking detached methods. */
import { mock, mockReset } from 'jest-mock-extended';

import type { StoragePort } from '@shared/ports/storage.port';
import type { MockProxy } from 'jest-mock-extended';

import {
  ProjectNotFoundError,
  ProjectSlugAlreadyExistsError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { UpdateProjectUseCase } from '@modules/project/domain/use-cases/update-project.use-case';

import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';
import type { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

describe('[UNIT] UpdateProjectUseCase - update project metadata', () => {
  let useCase: UpdateProjectUseCase;
  const projectPort: MockProxy<ProjectPort> = mock<ProjectPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const projectLintPort: MockProxy<ProjectLintPort> = mock<ProjectLintPort>();
  const projectLintScheduler: MockProxy<ProjectSpecRevisionService> =
    mock<ProjectSpecRevisionService>();

  beforeEach(() => {
    mockReset(projectPort);
    mockReset(storagePort);
    mockReset(rulesetPort);
    mockReset(projectLintPort);
    mockReset(projectLintScheduler);
    useCase = new UpdateProjectUseCase(
      projectPort,
      storagePort,
      rulesetPort,
      projectLintScheduler,
    );
  });

  it('updates title, slug, and syncs info.title in spec.yaml', async () => {
    const project = buildProjectModel();
    const updatedProject = buildProjectModel({
      title: 'Payments API',
      slug: 'payments-api',
    });

    projectPort.findById
      .mockResolvedValueOnce(project)
      .mockResolvedValue(updatedProject);
    projectPort.findByIdentity.mockResolvedValue(null);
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

    expect(projectPort.update).not.toHaveBeenCalled();
    expect(projectLintScheduler.save).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: project.id,
        expectedRevision: 0n,
        content: expect.stringContaining('title: Payments API'),
      }),
    );
    expect(storagePort.writeText).not.toHaveBeenCalled();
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

  it('sets activeRulesetId and schedules a re-lint', async () => {
    const rulesetId = 'b1888c84-d104-4515-8689-9099f69eebbc';
    const project = buildProjectModel();
    const updatedProject = buildProjectModel({ activeRulesetId: rulesetId });

    projectPort.findById.mockResolvedValue(project);
    rulesetPort.findById.mockResolvedValue({
      id: rulesetId,
      name: 'Retail',
      slug: 'retail',
      description: '',
      source: 'uploaded',
      isPlatformDefault: false,
      storageKey: 'catalog/rulesets-global/x/ruleset.yaml',
      git: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    projectPort.update.mockResolvedValue(updatedProject);

    const result = await useCase.execute({
      workspaceId: project.workspaceId,
      projectId: project.id,
      activeRulesetId: rulesetId,
    });

    expect(projectPort.update.mock.calls[0][2]).toEqual({
      activeRulesetId: rulesetId,
    });
    // The selection adapter owns the durable request; do not erase published diagnostics.
    expect(projectLintPort.markPending.mock.calls).toHaveLength(0);
    expect(projectLintScheduler.ensureSnapshot.mock.calls).toEqual([
      [project.workspaceId, project.id],
    ]);
    expect(result.activeRulesetId).toBe(rulesetId);
  });

  it('rejects unknown activeRulesetId', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);
    rulesetPort.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        workspaceId: project.workspaceId,
        projectId: project.id,
        activeRulesetId: 'c2999d95-e215-4626-979a-a1aa07affccd',
      }),
    ).rejects.toBeInstanceOf(ProjectValidationError);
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

  it('throws when the new name collides on spec version and document version', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);
    projectPort.findByIdentity.mockResolvedValue(
      buildProjectModel({ id: 'other-project-id', slug: 'payments-api' }),
    );

    await expect(
      useCase.execute({
        workspaceId: project.workspaceId,
        projectId: project.id,
        title: 'Payments API',
      }),
    ).rejects.toBeInstanceOf(ProjectSlugAlreadyExistsError);
  });
});
