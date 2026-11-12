import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Optional } from '@nestjs/common';
import { APP_CONFIG_PORT } from '@shared/tokens/port.tokens';
import { and, desc, eq, sql } from 'drizzle-orm';

import type { AppConfigPort } from '@shared/ports/app-config.port';

import { getDb } from '@infrastructure/database/drizzle.client';
import { requestLintInTransaction } from '@infrastructure/database/lint-job.adapter';
import {
  effectiveVersionSql,
  lockCatalogue,
} from '@infrastructure/database/ruleset-catalogue-lock';
import {
  projectsTable,
  rulesetPromotionsTable,
  rulesetVersionsTable,
} from '@infrastructure/database/schema';
import {
  ProjectSlugAlreadyExistsError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import { CreateProjectEntityMapper } from '@modules/project/spi/mappers/create-project-entity.mapper';
import { ProjectDomainMapper } from '@modules/project/spi/mappers/project-domain.mapper';

import type { ListProjectsModel } from '@modules/project/domain/models/list-projects.model';
import type { PersistProjectModel } from '@modules/project/domain/models/persist-project.model';
import type { ProjectModel } from '@modules/project/domain/models/project.model';
import type { UpdateProjectPatchModel } from '@modules/project/domain/models/update-project-patch.model';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';

const PROJECT_IDENTITY_UNIQUE_CONSTRAINT = 'projects_workspace_identity_unique';

@Injectable()
export class ProjectAdapter implements ProjectPort {
  constructor(
    @Optional()
    @Inject(APP_CONFIG_PORT)
    private readonly config?: Pick<AppConfigPort, 'linterEngineId'>,
  ) {}

  private engineId() {
    if (!this.config?.linterEngineId)
      throw new Error('Lint engine identity is required');

    return this.config.linterEngineId;
  }

  async create(project: PersistProjectModel): Promise<ProjectModel> {
    const db = getDb();

    try {
      return await db.transaction(async (tx) => {
        await lockCatalogue(tx);
        const [createdProject] = await tx
          .insert(projectsTable)
          .values(CreateProjectEntityMapper.toEntity(project))
          .returning();
        const [version] = await tx
          .select({ id: effectiveVersionSql })
          .from(projectsTable)
          .where(eq(projectsTable.id, createdProject.id));

        if (version.id) {
          const [row] = await tx
            .select()
            .from(rulesetVersionsTable)
            .where(eq(rulesetVersionsTable.id, String(version.id)));
          await tx.insert(rulesetPromotionsTable).values({
            rulesetId: row.rulesetId,
            versionId: row.id,
            includeImplicit: false,
            targetProjectId: createdProject.id,
            reason: 'creation',
          });
        }

        return ProjectDomainMapper.toModel(createdProject);
      });
    } catch (error) {
      rethrowIfIdentityConflict(error);
    }
  }

  async findByIdentity(
    workspaceId: string,
    slug: string,
    specVersion: string,
    documentVersion: string,
  ): Promise<ProjectModel | null> {
    const db = getDb();
    const [project] = await db
      .select()
      .from(projectsTable)
      .where(
        and(
          eq(projectsTable.workspaceId, workspaceId),
          eq(projectsTable.slug, slug),
          eq(projectsTable.specVersion, specVersion),
          eq(projectsTable.documentVersion, documentVersion),
        ),
      )
      .limit(1);

    return project ? ProjectDomainMapper.toModel(project) : null;
  }

  async findById(
    workspaceId: string,
    projectId: string,
  ): Promise<ProjectModel | null> {
    const db = getDb();
    const [project] = await db
      .select()
      .from(projectsTable)
      .where(
        and(
          eq(projectsTable.workspaceId, workspaceId),
          eq(projectsTable.id, projectId),
        ),
      )
      .limit(1);

    return project ? ProjectDomainMapper.toModel(project) : null;
  }

  async update(
    workspaceId: string,
    projectId: string,
    patch: UpdateProjectPatchModel,
  ): Promise<ProjectModel | null> {
    const db = getDb();

    try {
      return await db.transaction(async (tx) => {
        await lockCatalogue(tx);
        const [before] = await tx
          .select()
          .from(projectsTable)
          .where(
            and(
              eq(projectsTable.id, projectId),
              eq(projectsTable.workspaceId, workspaceId),
            ),
          )
          .for('update');

        if (!before) return null;

        const metadataChange = Object.keys(patch).some(
          (key) => !['currentStep', 'activeRulesetId'].includes(key),
        );

        if (before.specRevision > 0n && metadataChange) return null;

        if (
          patch.activeRulesetId !== undefined &&
          patch.activeRulesetId !== before.activeRulesetId
        ) {
          const [selection] = await tx
            .execute<{
              version_id: string;
            }>(
              sql`SELECT a.version_id FROM ruleset_active_versions a WHERE a.ruleset_id = COALESCE(${patch.activeRulesetId}, (SELECT id FROM rulesets WHERE is_platform_default))`,
            )
            .then((result) => result.rows);

          if (!selection)
            throw new ProjectValidationError(
              'Promote a stored version of the selected ruleset first',
            );
        }

        const [updatedProject] = await tx
          .update(projectsTable)
          .set({ ...patch, updatedAt: new Date() })
          .where(eq(projectsTable.id, projectId))
          .returning();

        if (
          patch.activeRulesetId !== undefined &&
          patch.activeRulesetId !== before.activeRulesetId
        ) {
          const [effective] = await tx
            .select({ id: effectiveVersionSql })
            .from(projectsTable)
            .where(eq(projectsTable.id, projectId));

          if (effective.id) {
            if (updatedProject.specRevision > 0n)
              await requestLintInTransaction(tx, {
                projectId,
                requestId: randomUUID(),
                specRevision: updatedProject.specRevision,
                rulesetVersionId: String(effective.id),
                engineId: this.engineId(),
                policyId: 'studio-v1',
              });
            else {
              const [version] = await tx
                .select()
                .from(rulesetVersionsTable)
                .where(eq(rulesetVersionsTable.id, String(effective.id)));
              await tx.insert(rulesetPromotionsTable).values({
                rulesetId: version.rulesetId,
                versionId: version.id,
                includeImplicit: false,
                targetProjectId: projectId,
                reason: 'selection',
              });
            }
          } else if (updatedProject.specRevision > 0n) {
            throw new ProjectValidationError(
              'Promote a stored version of the selected ruleset first',
            );
          }
        }

        return ProjectDomainMapper.toModel(updatedProject);
      });
    } catch (error) {
      rethrowIfIdentityConflict(error);
    }
  }

  async delete(workspaceId: string, projectId: string): Promise<boolean> {
    const db = getDb();
    const deletedProjects = await db
      .delete(projectsTable)
      .where(
        and(
          eq(projectsTable.workspaceId, workspaceId),
          eq(projectsTable.id, projectId),
        ),
      )
      .returning({ id: projectsTable.id });

    return deletedProjects.length > 0;
  }

  async list(
    workspaceId: string,
    page: number,
    limit: number,
  ): Promise<ListProjectsModel> {
    const db = getDb();
    const offset = (page - 1) * limit;
    const projects = await db
      .select()
      .from(projectsTable)
      .where(eq(projectsTable.workspaceId, workspaceId))
      .orderBy(desc(projectsTable.updatedAt))
      .limit(limit + 1)
      .offset(offset);

    const hasNext = projects.length > limit;
    const paginatedItems = hasNext ? projects.slice(0, limit) : projects;

    return {
      items: paginatedItems.map((project) =>
        ProjectDomainMapper.toModel(project),
      ),
      hasNext,
    };
  }
}

export function rethrowIfIdentityConflict(error: unknown): never {
  if (isIdentityUniqueViolation(error)) {
    throw new ProjectSlugAlreadyExistsError();
  }

  throw error;
}

function isIdentityUniqueViolation(error: unknown): boolean {
  const pgError = unwrapPgConstraintError(error);
  return (
    pgError?.code === '23505' &&
    pgError.constraint === PROJECT_IDENTITY_UNIQUE_CONSTRAINT
  );
}

function unwrapPgConstraintError(
  error: unknown,
): { code?: string; constraint?: string } | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }

  if ('cause' in error && error.cause && typeof error.cause === 'object') {
    return error.cause;
  }

  return error;
}
