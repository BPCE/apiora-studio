import { validateProjectSpecYaml } from '@apiora/oas-parser';
import { Inject, Injectable } from '@nestjs/common';

import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  STORAGE_PORT,
} from '@infrastructure/tokens/port.tokens';
import { ensureProjectIdentityAvailable } from '@modules/project/domain/services/ensure-project-identity-available';
import { ProjectLintScheduler } from '@modules/project/domain/services/project-lint.scheduler';
import { buildProjectMetadataPatchFromSpec } from '@modules/project/domain/services/project-metadata-from-spec.util';

import {
  ProjectNotFoundError,
  ProjectValidationError,
} from '../errors/project.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { ProjectModel } from '../models/project.model';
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

    const metadataPatch = buildProjectMetadataPatchFromSpec(
      project,
      model.content,
    );
    if (
      metadataPatch.specVersion !== undefined ||
      metadataPatch.documentVersion !== undefined ||
      metadataPatch.slug !== undefined
    ) {
      await ensureProjectIdentityAvailable(this.projectPort, {
        workspaceId: project.workspaceId,
        slug: metadataPatch.slug ?? project.slug,
        specVersion: metadataPatch.specVersion ?? project.specVersion,
        documentVersion:
          metadataPatch.documentVersion !== undefined
            ? metadataPatch.documentVersion
            : project.documentVersion,
        excludeProjectId: project.id,
      });
    }

    const storageKey = buildProjectSpecStorageKey(
      model.workspaceId,
      model.projectId,
    );
    await this.storagePort.writeText(storageKey, model.content);
    await this.syncProjectMetadataFromSpec(project, metadataPatch);
    await this.projectLintPort.markPending(model.projectId);
    this.projectLintScheduler.schedule(model.workspaceId, model.projectId);

    return { format: 'yaml', content: model.content };
  }

  private async syncProjectMetadataFromSpec(
    project: ProjectModel,
    patch: ReturnType<typeof buildProjectMetadataPatchFromSpec>,
  ): Promise<void> {
    if (Object.keys(patch).length === 0) {
      return;
    }

    await this.projectPort.update(project.workspaceId, project.id, patch);
  }
}
