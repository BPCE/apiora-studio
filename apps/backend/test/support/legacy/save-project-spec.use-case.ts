import { validateProjectSpecYaml } from '@apiora/oas-parser';
import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { StoragePort } from '@shared/ports/storage.port';

import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import {
  ProjectNotFoundError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { ensureProjectIdentityAvailable } from '@modules/project/domain/helpers/ensure-project-identity-available';
import { buildProjectMetadataPatchFromSpec } from '@modules/project/domain/helpers/project-metadata-from-spec';
import { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';

import { ProjectLintSchedulerService } from './project-lint-scheduler.service';

import type { ProjectModel } from '@modules/project/domain/models/project.model';
import type { ProjectSpecModel } from '@modules/project/domain/models/project-spec.model';
import type { SaveProjectSpecModel } from '@modules/project/domain/models/save-project-spec.model';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';

@Injectable()
export class SaveProjectSpecUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(PROJECT_LINT_PORT)
    private readonly projectLintPort: ProjectLintPort,
    private readonly projectLintScheduler: ProjectLintSchedulerService,
    @Optional() private readonly specRevisions?: ProjectSpecRevisionService,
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

    if (
      this.specRevisions &&
      (this.specRevisions.enabledFor(model.projectId) ||
        (project.specRevision ?? 0n) > 0n)
    ) {
      const saved = await this.specRevisions.save(model);
      this.projectLintScheduler.schedule(model.workspaceId, model.projectId);
      return saved;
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
    await this.specRevisions?.assertLegacyWriteCurrent(
      model.workspaceId,
      model.projectId,
    );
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
