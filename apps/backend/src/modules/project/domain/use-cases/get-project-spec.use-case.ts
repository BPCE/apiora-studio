import { Inject, Injectable } from '@nestjs/common';
import { parse as parseYaml } from 'yaml';

import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { PROJECT_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';

import {
  ProjectNotFoundError,
  ProjectSpecNotFoundError,
} from '../errors/project.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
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

    const storageKey = buildProjectSpecStorageKey(workspaceId, projectId);
    const specExists = await this.storagePort.exists(storageKey);
    if (!specExists) {
      throw new ProjectSpecNotFoundError(projectId);
    }

    const yamlContent = await this.storagePort.readText(storageKey);

    if (format === 'yaml') {
      return { format: 'yaml', content: yamlContent };
    }

    const parsed = parseYaml(yamlContent);
    return {
      format: 'json',
      content: JSON.stringify(parsed, null, 2),
    };
  }
}
