import { updateOpenApiInfoTitleInYaml } from '@apiora/oas-parser';
import { Inject, Injectable } from '@nestjs/common';

import { PROJECT_STEPS } from '@common/consts/project.const';
import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { slugify } from '@common/utils/slugify.util';
import { PROJECT_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';

import {
  ProjectNotFoundError,
  ProjectSlugAlreadyExistsError,
  ProjectValidationError,
} from '../errors/project.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { ProjectModel } from '../models/project.model';
import type { UpdateProjectModel } from '../models/update-project.model';
import type { UpdateProjectPatchModel } from '../models/update-project-patch.model';
import type { ProjectPort } from '../ports/project.port';

@Injectable()
export class UpdateProjectUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  async execute(model: UpdateProjectModel): Promise<ProjectModel> {
    this.validatePayload(model);

    const project = await this.projectPort.findById(
      model.workspaceId,
      model.projectId,
    );
    if (!project) {
      throw new ProjectNotFoundError(model.projectId);
    }

    const patch = await this.buildPatch(model, project);
    if (Object.keys(patch).length === 0) {
      return project;
    }

    const updatedProject = await this.projectPort.update(
      model.workspaceId,
      model.projectId,
      patch,
    );
    if (!updatedProject) {
      throw new ProjectNotFoundError(model.projectId);
    }

    if (patch.title) {
      await this.syncSpecInfoTitle(
        model.workspaceId,
        model.projectId,
        patch.title,
      );
    }

    return updatedProject;
  }

  private validatePayload(model: UpdateProjectModel): void {
    if (model.title === undefined && model.currentStep === undefined) {
      throw new ProjectValidationError(
        'At least one field is required: title or currentStep',
      );
    }

    if (model.title !== undefined && model.title.trim().length === 0) {
      throw new ProjectValidationError('title must not be empty');
    }

    if (
      model.currentStep !== undefined &&
      !(PROJECT_STEPS as readonly string[]).includes(model.currentStep)
    ) {
      throw new ProjectValidationError(
        `Unsupported project step: ${model.currentStep}`,
      );
    }
  }

  private async buildPatch(
    model: UpdateProjectModel,
    project: ProjectModel,
  ): Promise<UpdateProjectPatchModel> {
    const patch: UpdateProjectPatchModel = {};

    if (
      model.currentStep !== undefined &&
      model.currentStep !== project.currentStep
    ) {
      patch.currentStep = model.currentStep;
    }

    if (model.title !== undefined) {
      const normalizedTitle = model.title.trim();
      if (normalizedTitle !== project.title) {
        const slug = slugify(normalizedTitle);
        await this.assertSlugAvailable(
          model.workspaceId,
          model.projectId,
          slug,
        );
        patch.title = normalizedTitle;
        patch.slug = slug;
      }
    }

    return patch;
  }

  private async assertSlugAvailable(
    workspaceId: string,
    projectId: string,
    slug: string,
  ): Promise<void> {
    const existingProject = await this.projectPort.findBySlug(
      workspaceId,
      slug,
    );
    if (existingProject && existingProject.id !== projectId) {
      throw new ProjectSlugAlreadyExistsError(slug);
    }
  }

  private async syncSpecInfoTitle(
    workspaceId: string,
    projectId: string,
    title: string,
  ): Promise<void> {
    const storageKey = buildProjectSpecStorageKey(workspaceId, projectId);
    const specExists = await this.storagePort.exists(storageKey);
    if (!specExists) {
      return;
    }

    const yamlContent = await this.storagePort.readText(storageKey);
    try {
      const updatedYaml = updateOpenApiInfoTitleInYaml(yamlContent, title);
      await this.storagePort.writeText(storageKey, updatedYaml);
    } catch {
      throw new ProjectValidationError(
        'Unable to update OpenAPI info.title in spec',
      );
    }
  }
}
