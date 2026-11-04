import { Inject, Injectable, Optional } from '@nestjs/common';
import { PROJECT_PORT, STORAGE_PORT } from '@shared/tokens/port.tokens';
import { parse as parseYaml } from 'yaml';

import type { StoragePort } from '@shared/ports/storage.port';

import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';

import {
  ProjectNotFoundError,
  ProjectSpecNotFoundError,
} from '../errors/project.error';
import {
  ProjectSpecRevisionService,
  specEtag,
} from '../services/project-spec-revision.service';

import type {
  ProjectSpecFormat,
  ProjectSpecModel,
} from '../models/project-spec.model';
import type { ProjectPort } from '../ports/project.port';

@Injectable()
export class GetProjectSpecUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Optional() private readonly revisions?: ProjectSpecRevisionService,
  ) {}

  async execute(
    workspaceId: string,
    projectId: string,
    format: ProjectSpecFormat = 'yaml',
  ): Promise<ProjectSpecModel> {
    const project = await this.projectPort.findById(workspaceId, projectId);
    if (!project) {
      throw new ProjectNotFoundError(projectId);
    }

    const snapshot = await this.revisions?.read(workspaceId, projectId);
    if ((project.specRevision ?? 0n) > 0n && !snapshot)
      throw new ProjectSpecNotFoundError(projectId);
    const metadata =
      this.revisions?.enabledFor(projectId) || snapshot
        ? {
            specRevision: (snapshot?.revision ?? 0n).toString(),
            etag: specEtag(projectId, snapshot?.revision ?? 0n),
          }
        : {};
    if (snapshot)
      return {
        format,
        content:
          format === 'yaml'
            ? snapshot.content
            : JSON.stringify(parseYaml(snapshot.content), null, 2),
        ...metadata,
      };

    const storageKey = buildProjectSpecStorageKey(workspaceId, projectId);
    const specExists = await this.storagePort.exists(storageKey);
    if (!specExists) {
      throw new ProjectSpecNotFoundError(projectId);
    }

    const yamlContent = await this.storagePort.readText(storageKey);

    if (format === 'yaml') {
      return { format: 'yaml', content: yamlContent, ...metadata };
    }

    const parsed = parseYaml(yamlContent);
    return {
      ...metadata,
      format: 'json',
      content: JSON.stringify(parsed, null, 2),
    };
  }
}
