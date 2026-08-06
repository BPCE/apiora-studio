import { Inject, Injectable } from '@nestjs/common';

import { PROJECT_PORT } from '@infrastructure/tokens/port.tokens';

import type { ListProjectsModel } from '../models/list-projects.model';
import type { ProjectPort } from '../ports/project.port';

@Injectable()
export class ListProjectsUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
  ) {}

  execute(
    workspaceId: string,
    page: number,
    limit: number,
  ): Promise<ListProjectsModel> {
    return this.projectPort.list(workspaceId, page, limit);
  }
}
