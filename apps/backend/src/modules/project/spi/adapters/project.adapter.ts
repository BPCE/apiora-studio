import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';

import { getDb } from '@infrastructure/database/drizzle.client';
import { projectsTable } from '@infrastructure/database/schema';
import { CreateProjectEntityMapper } from '@modules/project/spi/mappers/create-project-entity.mapper';
import { ProjectDomainMapper } from '@modules/project/spi/mappers/project-domain.mapper';

import type { ListProjectsModel } from '@modules/project/domain/models/list-projects.model';
import type { PersistProjectModel } from '@modules/project/domain/models/persist-project.model';
import type { ProjectModel } from '@modules/project/domain/models/project.model';
import type { UpdateProjectPatchModel } from '@modules/project/domain/models/update-project-patch.model';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';

@Injectable()
export class ProjectAdapter implements ProjectPort {
  async create(project: PersistProjectModel): Promise<ProjectModel> {
    const db = getDb();
    const [createdProject] = await db
      .insert(projectsTable)
      .values(CreateProjectEntityMapper.toEntity(project))
      .returning();

    return ProjectDomainMapper.toModel(createdProject);
  }

  async findBySlug(
    workspaceId: string,
    slug: string,
  ): Promise<ProjectModel | null> {
    const db = getDb();
    const [project] = await db
      .select()
      .from(projectsTable)
      .where(
        and(
          eq(projectsTable.workspaceId, workspaceId),
          eq(projectsTable.slug, slug),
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
        ),
      )
      .returning();

    return updatedProject ? ProjectDomainMapper.toModel(updatedProject) : null;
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
