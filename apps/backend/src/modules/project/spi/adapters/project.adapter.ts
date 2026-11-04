import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';

import { getDb } from '@infrastructure/database/drizzle.client';
import { projectsTable } from '@infrastructure/database/schema';
import { ProjectSlugAlreadyExistsError } from '@modules/project/domain/errors/project.error';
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
  async create(project: PersistProjectModel): Promise<ProjectModel> {
    const db = getDb();
    try {
      const [createdProject] = await db
        .insert(projectsTable)
        .values(CreateProjectEntityMapper.toEntity(project))
        .returning();

      return ProjectDomainMapper.toModel(createdProject);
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
      const [updatedProject] = await db
        .update(projectsTable)
        .set({
          ...patch,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(projectsTable.workspaceId, workspaceId),
            eq(projectsTable.id, projectId),
            Object.keys(patch).some((key) => key !== 'currentStep')
              ? eq(projectsTable.specRevision, 0n)
              : undefined,
          ),
        )
        .returning();

      return updatedProject
        ? ProjectDomainMapper.toModel(updatedProject)
        : null;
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
