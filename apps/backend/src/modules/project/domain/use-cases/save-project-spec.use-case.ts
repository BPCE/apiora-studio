import {
  detectSpecIdentity,
  validateProjectSpecYaml,
} from '@apiora/oas-parser';
import { Inject, Injectable } from '@nestjs/common';
import { parse } from 'yaml';

import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  STORAGE_PORT,
} from '@infrastructure/tokens/port.tokens';
import { ProjectLintScheduler } from '@modules/project/domain/services/project-lint.scheduler';

import {
  ProjectNotFoundError,
  ProjectValidationError,
} from '../errors/project.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { ProjectSpecModel } from '../models/project-spec.model';
import type { SaveProjectSpecModel } from '../models/save-project-spec.model';
import type { ProjectPort } from '../ports/project.port';
import type { ProjectLintPort } from '../ports/project-lint.port';

@Injectable()
export class SaveProjectSpecUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(PROJECT_LINT_PORT)
    private readonly projectLintPort: ProjectLintPort,
    private readonly projectLintScheduler: ProjectLintScheduler,
  ) {}

  async execute(model: SaveProjectSpecModel): Promise<ProjectSpecModel> {
    const project = await this.projectPort.findById(
      model.workspaceId,
      model.projectId,
    );
    if (!project) {
      throw new ProjectNotFoundError(model.projectId);
    }

    const validation = validateProjectSpecYaml(model.content);
    if (!validation.valid) {
      throw new ProjectValidationError(validation.message);
    }

    const storageKey = buildProjectSpecStorageKey(
      model.workspaceId,
      model.projectId,
    );
    await this.storagePort.writeText(storageKey, model.content);
    await this.syncSpecVersion(project, model.content);
    await this.projectLintPort.markPending(model.projectId);
    this.projectLintScheduler.schedule(model.workspaceId, model.projectId);

    return { format: 'yaml', content: model.content };
  }

  private async syncSpecVersion(
    project: { workspaceId: string; id: string; specVersion: string },
    content: string,
  ): Promise<void> {
    let parsed: unknown;
    try {
      parsed = parse(content);
    } catch {
      return;
    }

    if (!isSpecMapping(parsed)) {
      return;
    }

    const specVersion = detectSpecIdentity(parsed).version;
    if (!specVersion || specVersion === project.specVersion) {
      return;
    }

    await this.projectPort.update(project.workspaceId, project.id, {
      specVersion,
    });
  }
}

function isSpecMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
