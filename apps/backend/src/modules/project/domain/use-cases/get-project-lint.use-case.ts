import { Inject, Injectable } from '@nestjs/common';

import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
} from '@infrastructure/tokens/port.tokens';

import { ProjectNotFoundError } from '../errors/project.error';

import type { ProjectLintModel } from '../models/project-lint.model';
import type { ProjectPort } from '../ports/project.port';
import type { ProjectLintPort } from '../ports/project-lint.port';

@Injectable()
export class GetProjectLintUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(PROJECT_LINT_PORT)
    private readonly projectLintPort: ProjectLintPort,
  ) {}

  async execute(
    workspaceId: string,
    projectId: string,
  ): Promise<ProjectLintModel> {
    const project = await this.projectPort.findById(workspaceId, projectId);
    if (!project) {
      throw new ProjectNotFoundError(projectId);
    }

    const cached = await this.projectLintPort.findByProjectId(projectId);
    if (cached) {
      return cached;
    }

    return {
      projectId,
      lintedAt: new Date(0),
      hasErrors: false,
      summary: { error: 0, warn: 0, info: 0, hint: 0 },
      diagnostics: [],
      rulesetId: null,
    };
  }
}
