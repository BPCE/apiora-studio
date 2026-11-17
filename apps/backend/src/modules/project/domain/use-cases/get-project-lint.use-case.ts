import { Inject, Injectable } from '@nestjs/common';
import { PROJECT_LINT_PORT } from '@shared/tokens/port.tokens';

import type { ProjectLintDiagnosticsQuery } from '@apiora/contracts';

import type { ProjectLintPort } from '../ports/project-lint.port';

@Injectable()
export class GetProjectLintUseCase {
  constructor(
    @Inject(PROJECT_LINT_PORT)
    private readonly projectLintPort: ProjectLintPort,
  ) {}

  execute(workspaceId: string, projectId: string, etag?: string) {
    return this.projectLintPort.readSummary(workspaceId, projectId, etag);
  }

  diagnostics(
    workspaceId: string,
    projectId: string,
    query: ProjectLintDiagnosticsQuery,
  ) {
    return this.projectLintPort.readDiagnostics(workspaceId, projectId, query);
  }
}
