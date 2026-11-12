import { Inject, Injectable } from '@nestjs/common';
import { PROJECT_PORT, STORAGE_PORT } from '@shared/tokens/port.tokens';

import type { StoragePort } from '@shared/ports/storage.port';

import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { buildProjectMetadataPatchFromSpec } from '@modules/project/domain/helpers/project-metadata-from-spec';

import type { ListProjectsModel } from '../models/list-projects.model';
import type { ProjectModel } from '../models/project.model';
import type { ProjectPort } from '../ports/project.port';

@Injectable()
export class ListProjectsUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  async execute(
    workspaceId: string,
    page: number,
    limit: number,
  ): Promise<ListProjectsModel> {
    const projects = await this.projectPort.list(workspaceId, page, limit);
    const items = await Promise.all(
      projects.items.map((project) =>
        this.backfillMetadataFromSpecIfNeeded(workspaceId, project),
      ),
    );

    return {
      ...projects,
      items,
    };
  }

  private async backfillMetadataFromSpecIfNeeded(
    workspaceId: string,
    project: ProjectModel,
  ): Promise<ProjectModel> {
    if ((project.specRevision ?? 0n) > 0n || project.description.trim()) {
      return project;
    }

    const storageKey = buildProjectSpecStorageKey(workspaceId, project.id);

    if (!(await this.storagePort.exists(storageKey))) {
      return project;
    }

    const content = await this.storagePort.readText(storageKey);
    const patch = buildProjectMetadataPatchFromSpec(project, content);

    if (Object.keys(patch).length === 0) {
      return project;
    }

    const updated = await this.projectPort.update(
      workspaceId,
      project.id,
      patch,
    );
    return updated ?? project;
  }
}
