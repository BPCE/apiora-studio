import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { ProjectNotFoundError } from '@modules/project/domain/errors/project.error';
import { buildProjectModel } from '@modules/project/domain/models/__fixtures__/project-model.fixture';
import { GetProjectLintUseCase } from '@modules/project/domain/use-cases/get-project-lint.use-case';

import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';

describe('[UNIT] GetProjectLintUseCase - get project lint cache', () => {
  let useCase: GetProjectLintUseCase;
  const projectPort: MockProxy<ProjectPort> = mock<ProjectPort>();
  const projectLintPort: MockProxy<ProjectLintPort> = mock<ProjectLintPort>();

  beforeEach(() => {
    mockReset(projectPort);
    mockReset(projectLintPort);
    useCase = new GetProjectLintUseCase(projectPort, projectLintPort);
  });

  it('returns cached lint when present', async () => {
    const project = buildProjectModel();
    const cached = {
      projectId: project.id,
      lintedAt: new Date('2026-05-20T10:00:00.000Z'),
      hasErrors: true,
      summary: { error: 1, warn: 0, info: 0, hint: 0 },
      diagnostics: [],
      rulesetId: null,
    };

    projectPort.findById.mockResolvedValue(project);
    projectLintPort.findByProjectId.mockResolvedValue(cached);

    const result = await useCase.execute(project.workspaceId, project.id);

    expect(result).toEqual(cached);
  });

  it('returns an empty lint state when never linted', async () => {
    const project = buildProjectModel();
    projectPort.findById.mockResolvedValue(project);
    projectLintPort.findByProjectId.mockResolvedValue(null);

    const result = await useCase.execute(project.workspaceId, project.id);

    expect(result.projectId).toBe(project.id);
    expect(result.hasErrors).toBe(false);
    expect(result.diagnostics).toEqual([]);
    expect(result.lintedAt.getTime()).toBe(0);
  });

  it('throws when the project does not exist', async () => {
    projectPort.findById.mockResolvedValue(null);

    await expect(
      useCase.execute(
        '10bd316d-3ca8-46df-a42b-277216c9a777',
        '0b1982ec-37d5-44dc-9f15-fc09f29d6c5f',
      ),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
  });
});
