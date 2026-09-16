import { buildInitialOpenApiSpecYaml } from '@apiora/oas-parser';
import { Inject, Injectable } from '@nestjs/common';

import {
  DEFAULT_PROJECT_DOCUMENT_VERSION,
  DEFAULT_PROJECT_STEP,
  PROJECT_TYPES,
  SPEC_FAMILIES,
  SUPPORTED_CREATE_PROJECT_TYPES,
  SUPPORTED_OPENAPI_VERSIONS,
} from '@common/consts/project.const';
import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { slugify } from '@common/utils/slugify.util';
import { PROJECT_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import { ensureProjectIdentityAvailable } from '@modules/project/domain/services/ensure-project-identity-available';
import { ProjectLintScheduler } from '@modules/project/domain/services/project-lint.scheduler';

import { ProjectValidationError } from '../errors/project.error';

import type { ProjectType, SpecFamily } from '@common/consts/project.const';
import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { CreateProjectModel } from '../models/create-project.model';
import type { ProjectModel } from '../models/project.model';
import type { ProjectPort } from '../ports/project.port';

@Injectable()
export class CreateProjectUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    private readonly projectLintScheduler: ProjectLintScheduler,
  ) {}

  async execute(model: CreateProjectModel): Promise<ProjectModel> {
    this.validateProjectType(model.projectType);
    this.validateSpecVersion(model.projectType, model.specVersion);

    const slug = slugify(model.title);
    const documentVersion = DEFAULT_PROJECT_DOCUMENT_VERSION;
    await ensureProjectIdentityAvailable(this.projectPort, {
      workspaceId: model.workspaceId,
      slug,
      specVersion: model.specVersion,
      documentVersion,
    });

    const project = await this.projectPort.create({
      workspaceId: model.workspaceId,
      title: model.title,
      slug,
      description: '',
      projectType: model.projectType,
      specFamily: this.resolveSpecFamily(model.projectType),
      specVersion: model.specVersion,
      documentVersion,
      currentStep: DEFAULT_PROJECT_STEP,
    });

    const specYaml = buildInitialOpenApiSpecYaml({
      title: model.title,
      specVersion: model.specVersion,
      documentVersion,
    });
    const storageKey = buildProjectSpecStorageKey(
      project.workspaceId,
      project.id,
    );
    await this.storagePort.writeText(storageKey, specYaml);
    this.projectLintScheduler.schedule(project.workspaceId, project.id);

    return project;
  }

  private validateProjectType(projectType: ProjectType): void {
    if (!(PROJECT_TYPES as readonly string[]).includes(projectType)) {
      throw new ProjectValidationError(
        `Unsupported project type: ${projectType}`,
      );
    }

    if (
      !(SUPPORTED_CREATE_PROJECT_TYPES as readonly string[]).includes(
        projectType,
      )
    ) {
      throw new ProjectValidationError(
        `Project type is not available yet: ${projectType}`,
      );
    }
  }

  private validateSpecVersion(
    projectType: ProjectType,
    specVersion: string,
  ): void {
    if (
      projectType === 'rest' &&
      !(SUPPORTED_OPENAPI_VERSIONS as readonly string[]).includes(specVersion)
    ) {
      throw new ProjectValidationError(
        `Unsupported OpenAPI version: ${specVersion}`,
      );
    }
  }

  private resolveSpecFamily(projectType: ProjectType): SpecFamily {
    const specFamily = projectType === 'rest' ? 'openapi' : projectType;
    if (!(SPEC_FAMILIES as readonly string[]).includes(specFamily)) {
      throw new ProjectValidationError(
        `Unsupported spec family: ${specFamily}`,
      );
    }

    return specFamily;
  }
}
