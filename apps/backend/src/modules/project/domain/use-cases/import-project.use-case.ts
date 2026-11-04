import {
  isOpenApiStudioContentTooLarge,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
} from '@apiora/contracts';
import {
  detectSpecIdentity,
  parseOpenApiInfoFieldsFromYaml,
  updateOpenApiInfoTitleInYaml,
  validateProjectSpecYaml,
} from '@apiora/oas-parser';
import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';
import { parse, stringify } from 'yaml';

import type { StoragePort } from '@shared/ports/storage.port';

import {
  DEFAULT_PROJECT_DOCUMENT_VERSION,
  DEFAULT_PROJECT_SPEC_VERSION,
  DEFAULT_PROJECT_STEP,
  isSupportedOpenApiVersion,
  PROJECT_TYPES,
  SPEC_FAMILIES,
  SUPPORTED_CREATE_PROJECT_TYPES,
} from '@common/consts/project.const';
import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { slugify } from '@common/utils/slugify.util';
import { ensureProjectIdentityAvailable } from '@modules/project/domain/helpers/ensure-project-identity-available';
import { ProjectLintSchedulerService } from '@modules/project/domain/services/project-lint-scheduler.service';

import {
  ProjectNotFoundError,
  ProjectValidationError,
} from '../errors/project.error';
import { ProjectSpecRevisionService } from '../services/project-spec-revision.service';
import { SaveProjectSpecUseCase } from './save-project-spec.use-case';

import type { ProjectType, SpecFamily } from '@common/consts/project.const';
import type { ImportProjectModel } from '../models/import-project.model';
import type { ProjectModel } from '../models/project.model';
import type { ProjectPort } from '../ports/project.port';
import type { ProjectLintPort } from '../ports/project-lint.port';

export interface ImportProjectResult {
  project: ProjectModel;
  created: boolean;
}

@Injectable()
export class ImportProjectUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(PROJECT_LINT_PORT)
    private readonly projectLintPort: ProjectLintPort,
    private readonly projectLintScheduler: ProjectLintSchedulerService,
    @Optional() private readonly saveSpec?: SaveProjectSpecUseCase,
    @Optional() private readonly revisions?: ProjectSpecRevisionService,
  ) {}

  async execute(model: ImportProjectModel): Promise<ImportProjectResult> {
    this.validateProjectType(model.projectType);

    if (isOpenApiStudioContentTooLarge(model.content)) {
      throw new ProjectValidationError(
        OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
      );
    }

    const yaml = this.normalizeToYaml(model.content);
    const validation = validateProjectSpecYaml(yaml);
    if (!validation.valid) {
      throw new ProjectValidationError(validation.message);
    }

    const title = this.resolveTitle(model.title, yaml);
    const specVersion = this.resolveSpecVersion(model.projectType, yaml);

    if (model.projectId) {
      const project = await this.replaceExisting({
        workspaceId: model.workspaceId,
        projectId: model.projectId,
        title,
        yaml,
        specVersion,
        expectedRevision: model.expectedRevision,
        saveRequestId: model.saveRequestId,
      });
      return { project, created: false };
    }

    const project = await this.createImported({
      workspaceId: model.workspaceId,
      title,
      projectType: model.projectType,
      specVersion,
      yaml,
    });
    return { project, created: true };
  }

  private async createImported(input: {
    workspaceId: string;
    title: string;
    projectType: ProjectType;
    specVersion: string;
    yaml: string;
  }): Promise<ProjectModel> {
    const slug = slugify(input.title);
    const info = parseOpenApiInfoFieldsFromYaml(input.yaml);
    const documentVersion = info.version ?? DEFAULT_PROJECT_DOCUMENT_VERSION;
    await ensureProjectIdentityAvailable(this.projectPort, {
      workspaceId: input.workspaceId,
      slug,
      specVersion: input.specVersion,
      documentVersion,
    });

    const project = await this.projectPort.create({
      workspaceId: input.workspaceId,
      title: input.title,
      slug,
      description: info.description,
      projectType: input.projectType,
      specFamily: this.resolveSpecFamily(input.projectType),
      specVersion: input.specVersion,
      documentVersion,
      currentStep: DEFAULT_PROJECT_STEP,
    });

    const storageKey = buildProjectSpecStorageKey(
      project.workspaceId,
      project.id,
    );
    await this.storagePort.writeText(storageKey, input.yaml);
    this.projectLintScheduler.schedule(project.workspaceId, project.id);

    return project;
  }

  private async replaceExisting(input: {
    expectedRevision?: bigint;
    saveRequestId?: string;
    workspaceId: string;
    projectId: string;
    title: string;
    yaml: string;
    specVersion: string;
  }): Promise<ProjectModel> {
    const project = await this.projectPort.findById(
      input.workspaceId,
      input.projectId,
    );
    if (!project) {
      throw new ProjectNotFoundError(input.projectId);
    }

    if (
      (project.specRevision ?? 0n) > 0n ||
      this.revisions?.enabledFor(project.id)
    ) {
      if (!this.saveSpec)
        throw new ProjectValidationError(
          'Revision-aware save is not configured',
        );
      await this.saveSpec.execute({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        content: updateOpenApiInfoTitleInYaml(input.yaml, input.title),
        expectedRevision: input.expectedRevision,
        saveRequestId: input.saveRequestId,
      });
      return (await this.projectPort.findById(
        input.workspaceId,
        input.projectId,
      ))!;
    }
    const info = parseOpenApiInfoFieldsFromYaml(input.yaml);
    const documentVersion = info.version ?? project.documentVersion;
    const nextTitle =
      input.title !== project.title ? input.title : project.title;
    const nextSlug =
      input.title !== project.title ? slugify(input.title) : project.slug;
    const nextSpecVersion = input.specVersion;

    await ensureProjectIdentityAvailable(this.projectPort, {
      workspaceId: input.workspaceId,
      slug: nextSlug,
      specVersion: nextSpecVersion,
      documentVersion,
      excludeProjectId: project.id,
    });

    const storageKey = buildProjectSpecStorageKey(
      input.workspaceId,
      input.projectId,
    );
    await this.storagePort.writeText(storageKey, input.yaml);

    const patch: {
      title?: string;
      slug?: string;
      specVersion?: string;
      documentVersion?: string;
    } = {};
    if (nextTitle !== project.title) {
      patch.title = nextTitle;
      if (nextSlug !== project.slug) {
        patch.slug = nextSlug;
      }
    }
    if (nextSpecVersion !== project.specVersion) {
      patch.specVersion = nextSpecVersion;
    }
    if (documentVersion !== project.documentVersion) {
      patch.documentVersion = documentVersion;
    }

    const updated =
      Object.keys(patch).length > 0
        ? await this.projectPort.update(
            input.workspaceId,
            input.projectId,
            patch,
          )
        : project;

    if (!updated) {
      throw new ProjectNotFoundError(input.projectId);
    }

    await this.revisions?.assertLegacyWriteCurrent(
      input.workspaceId,
      input.projectId,
    );
    await this.projectLintPort.markPending(input.projectId);
    this.projectLintScheduler.schedule(input.workspaceId, input.projectId);

    return updated;
  }

  private normalizeToYaml(content: string): string {
    const withoutBom = content.replace(/^\uFEFF/, '');
    const trimmed = withoutBom.trim();
    if (!trimmed) {
      throw new ProjectValidationError('Spec content must not be empty');
    }

    let parsed: unknown;
    try {
      parsed = parse(trimmed);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new ProjectValidationError(`Invalid OpenAPI document: ${message}`);
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ProjectValidationError(
        'Invalid OpenAPI document: root must be a mapping (object).',
      );
    }

    if (trimmed.startsWith('{')) {
      return stringify(parsed, { lineWidth: 0 });
    }

    return withoutBom;
  }

  private resolveTitle(
    explicitTitle: string | undefined,
    yaml: string,
  ): string {
    const trimmed = explicitTitle?.trim();
    if (trimmed) {
      return trimmed;
    }

    try {
      const parsed = parse(yaml);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const info = (parsed as Record<string, unknown>)['info'];
        if (info && typeof info === 'object' && !Array.isArray(info)) {
          const rawTitle = (info as Record<string, unknown>)['title'];
          const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
          if (title) {
            return title;
          }
        }
      }
    } catch {
      // fall through
    }

    return 'Imported API';
  }

  private resolveSpecVersion(projectType: ProjectType, yaml: string): string {
    try {
      const parsed = parse(yaml);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const version = detectSpecIdentity(
          parsed as Record<string, unknown>,
        ).version;
        if (version) {
          this.validateSpecVersion(projectType, version);
          return version;
        }
      }
    } catch (error) {
      if (error instanceof ProjectValidationError) {
        throw error;
      }
    }

    this.validateSpecVersion(projectType, DEFAULT_PROJECT_SPEC_VERSION);
    return DEFAULT_PROJECT_SPEC_VERSION;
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
    if (projectType === 'rest' && !isSupportedOpenApiVersion(specVersion)) {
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
