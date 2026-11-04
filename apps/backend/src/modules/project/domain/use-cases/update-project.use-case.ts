import { randomUUID } from 'node:crypto';

import { updateOpenApiInfoTitleInYaml } from '@apiora/oas-parser';
import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  RULESET_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { StoragePort } from '@shared/ports/storage.port';

import { PROJECT_STEPS } from '@common/consts/project.const';
import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { slugify } from '@common/utils/slugify.util';
import { ensureProjectIdentityAvailable } from '@modules/project/domain/helpers/ensure-project-identity-available';
import { ProjectLintSchedulerService } from '@modules/project/domain/services/project-lint-scheduler.service';

import {
  ProjectNotFoundError,
  ProjectValidationError,
} from '../errors/project.error';
import { SpecRevisionConflictError } from '../ports/spec-revision.port';
import { ProjectSpecRevisionService } from '../services/project-spec-revision.service';

import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';
import type { ProjectModel } from '../models/project.model';
import type { UpdateProjectModel } from '../models/update-project.model';
import type { UpdateProjectPatchModel } from '../models/update-project-patch.model';
import type { ProjectPort } from '../ports/project.port';
import type { ProjectLintPort } from '../ports/project-lint.port';

@Injectable()
export class UpdateProjectUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(PROJECT_LINT_PORT)
    private readonly projectLintPort: ProjectLintPort,
    private readonly projectLintScheduler: ProjectLintSchedulerService,
    @Optional() private readonly revisions?: ProjectSpecRevisionService,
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

    if (patch.activeRulesetId !== undefined) {
      const selected = await this.projectPort.update(
        model.workspaceId,
        model.projectId,
        {
          activeRulesetId: patch.activeRulesetId,
          ...(patch.currentStep ? { currentStep: patch.currentStep } : {}),
        },
      );
      if (!selected) throw new ProjectNotFoundError(project.id);
      this.projectLintScheduler.schedule(model.workspaceId, model.projectId);
      if (!patch.title) return selected;
      // Reuse the title-save path, with the selection already committed and independently fenced.
      return this.execute({ ...model, activeRulesetId: undefined });
    }

    if (
      ((project.specRevision ?? 0n) > 0n ||
        this.revisions?.enabledFor(project.id)) &&
      patch.title
    ) {
      const current = await this.revisions?.read(
        model.workspaceId,
        model.projectId,
      );
      if (
        (current && current.revision !== (project.specRevision ?? 0n)) ||
        (!current && (project.specRevision ?? 0n) > 0n)
      )
        throw new SpecRevisionConflictError(
          'Project changed while updating its title',
        );
      const content =
        current?.content ??
        (await this.storagePort.readText(
          buildProjectSpecStorageKey(model.workspaceId, model.projectId),
        ));
      await this.revisions!.save({
        workspaceId: model.workspaceId,
        projectId: model.projectId,
        content: updateOpenApiInfoTitleInYaml(content, patch.title),
        expectedRevision: project.specRevision ?? 0n,
        saveRequestId: randomUUID(),
      });
      this.projectLintScheduler.schedule(model.workspaceId, model.projectId);
      if (patch.currentStep)
        await this.projectPort.update(model.workspaceId, model.projectId, {
          currentStep: patch.currentStep,
        });
      return (await this.projectPort.findById(
        model.workspaceId,
        model.projectId,
      ))!;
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

    if (
      patch.activeRulesetId !== undefined &&
      patch.activeRulesetId !== project.activeRulesetId
    ) {
      await this.projectLintPort.markPending(model.projectId);
      this.projectLintScheduler.schedule(model.workspaceId, model.projectId);
    }

    if (patch.title)
      await this.revisions?.assertLegacyWriteCurrent(
        model.workspaceId,
        model.projectId,
      );
    return updatedProject;
  }

  private validatePayload(model: UpdateProjectModel): void {
    if (
      model.title === undefined &&
      model.currentStep === undefined &&
      model.activeRulesetId === undefined
    ) {
      throw new ProjectValidationError(
        'At least one field is required: title, currentStep, or activeRulesetId',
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
        await ensureProjectIdentityAvailable(this.projectPort, {
          workspaceId: model.workspaceId,
          slug,
          specVersion: project.specVersion,
          documentVersion: project.documentVersion,
          excludeProjectId: model.projectId,
        });
        patch.title = normalizedTitle;
        patch.slug = slug;
      }
    }

    if (model.activeRulesetId !== undefined) {
      if (model.activeRulesetId === null) {
        if (project.activeRulesetId !== null) {
          patch.activeRulesetId = null;
        }
      } else if (model.activeRulesetId !== project.activeRulesetId) {
        const ruleset = await this.rulesetPort.findById(model.activeRulesetId);
        if (!ruleset) {
          throw new ProjectValidationError(
            `Unknown ruleset: ${model.activeRulesetId}`,
          );
        }
        patch.activeRulesetId = model.activeRulesetId;
      }
    }

    return patch;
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
