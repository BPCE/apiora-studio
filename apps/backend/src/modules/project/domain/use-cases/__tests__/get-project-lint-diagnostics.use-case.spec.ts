import { randomUUID } from 'node:crypto';

import { mock } from 'jest-mock-extended';

import { GetProjectLintDiagnosticsUseCase } from '@modules/project/domain/use-cases/get-project-lint-diagnostics.use-case';

import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';

const WORKSPACE_ID = randomUUID();
const PROJECT_ID = randomUUID();
const PUBLICATION_ID = randomUUID();

describe('GetProjectLintDiagnosticsUseCase', () => {
  it('passes the exact publication and filter to the scoped page read', async () => {
    const port = mock<ProjectLintPort>();
    const query = {
      publicationId: PUBLICATION_ID,
      limit: 20,
      severity: 'info' as const,
    };

    await new GetProjectLintDiagnosticsUseCase(port).execute(
      WORKSPACE_ID,
      PROJECT_ID,
      query,
    );

    expect(port.readDiagnostics.mock.calls).toEqual([
      [WORKSPACE_ID, PROJECT_ID, query],
    ]);
  });
});
