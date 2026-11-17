import { mock } from 'jest-mock-extended';

import { ProjectNotFoundError } from '@modules/project/domain/errors/project.error';
import { GetProjectLintUseCase } from '@modules/project/domain/use-cases/get-project-lint.use-case';

import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';

describe('GetProjectLintUseCase', () => {
  it('passes workspace scope and conditional read to the persistence port', async () => {
    const port = mock<ProjectLintPort>();
    const useCase = new GetProjectLintUseCase(port);
    await useCase.execute('workspace', 'project', 'etag');
    expect(port.readSummary.mock.calls).toEqual([
      ['workspace', 'project', 'etag'],
    ]);
  });

  it('preserves the not-found result without reading another workspace', async () => {
    const port = mock<ProjectLintPort>();
    port.readSummary.mockRejectedValue(new ProjectNotFoundError('project'));
    await expect(
      new GetProjectLintUseCase(port).execute('workspace', 'project'),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
  });

  it('passes the exact publication and filter to the scoped page read', async () => {
    const port = mock<ProjectLintPort>();
    const query = {
      publicationId: 'publication',
      limit: 20,
      severity: 'info' as const,
    };
    await new GetProjectLintUseCase(port).diagnostics(
      'workspace',
      'project',
      query,
    );
    expect(port.readDiagnostics.mock.calls).toEqual([
      ['workspace', 'project', query],
    ]);
  });
});
