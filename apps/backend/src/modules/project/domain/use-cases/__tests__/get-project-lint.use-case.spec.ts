import { randomUUID } from 'node:crypto';

import { mock } from 'jest-mock-extended';

import { ProjectNotFoundError } from '@modules/project/domain/errors/project.error';
import { GetProjectLintUseCase } from '@modules/project/domain/use-cases/get-project-lint.use-case';

import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';

const WORKSPACE_ID = randomUUID();
const PROJECT_ID = randomUUID();
const SUMMARY_ETAG = '"a3c5e7f90123456789abcdef01234567"';

describe('GetProjectLintUseCase', () => {
  it('passes workspace scope and conditional read to the persistence port', async () => {
    const port = mock<ProjectLintPort>();
    const useCase = new GetProjectLintUseCase(port);

    await useCase.execute(WORKSPACE_ID, PROJECT_ID, SUMMARY_ETAG);

    expect(port.readSummary.mock.calls).toEqual([
      [WORKSPACE_ID, PROJECT_ID, SUMMARY_ETAG],
    ]);
  });

  it('preserves the not-found result without reading another workspace', async () => {
    const port = mock<ProjectLintPort>();
    port.readSummary.mockRejectedValue(new ProjectNotFoundError(PROJECT_ID));

    await expect(
      new GetProjectLintUseCase(port).execute(WORKSPACE_ID, PROJECT_ID),
    ).rejects.toBeInstanceOf(ProjectNotFoundError);
  });
});
