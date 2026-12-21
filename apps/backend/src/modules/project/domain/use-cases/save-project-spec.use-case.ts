import { parseProjectSpecYaml } from '@apiora/oas-parser';
import { Inject, Injectable } from '@nestjs/common';
import { PROJECT_PORT } from '@shared/tokens/port.tokens';

import {
  ProjectNotFoundError,
  ProjectValidationError,
} from '../errors/project.error';
import { ensureSpecSize } from '../helpers/ensure-spec-size';
import { prepareProjectSpecMetadata } from '../helpers/project-metadata-from-spec';
import { ProjectSpecRevisionService } from '../services/project-spec-revision.service';

import type { ProjectSpecModel } from '../models/project-spec.model';
import type { SaveProjectSpecModel } from '../models/save-project-spec.model';
import type { ProjectPort } from '../ports/project.port';

@Injectable()
export class SaveProjectSpecUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    private readonly specRevisions: ProjectSpecRevisionService,
  ) {}

  async execute(model: SaveProjectSpecModel): Promise<ProjectSpecModel> {
    const project = await this.projectPort.findById(
      model.workspaceId,
      model.projectId,
    );

    if (!project) {
      throw new ProjectNotFoundError(model.projectId);
    }

    ensureSpecSize(model.content);
    const validation = parseProjectSpecYaml(model.content);

    if (!validation.valid) {
      throw new ProjectValidationError(validation.message);
    }

    return this.specRevisions.save(
      model,
      prepareProjectSpecMetadata(validation.document),
    );
  }
}
