import { Inject, Injectable } from '@nestjs/common';

import { PROJECT_PORT } from '@infrastructure/tokens/port.tokens';

import { ProjectNotFoundError } from '../errors/project.error';

import type { ProjectModel } from '../models/project.model';
import type { ProjectPort } from '../ports/project.port';

@Injectable()
export class GetProjectUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
  ) {}

  async execute(workspaceId: string, projectId: string): Promise<ProjectModel> {
    const project = await this.projectPort.findById(workspaceId, projectId);
    if (!project) {
      throw new ProjectNotFoundError(projectId);
    }

    return project;
  }
}
