import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';

import { getDb } from '@infrastructure/database/drizzle.client';
import { workspacesTable } from '@infrastructure/database/schema';
import { CreateWorkspaceEntityMapper } from '@modules/workspace/spi/mappers/create-workspace-entity.mapper';
import { WorkspaceDomainMapper } from '@modules/workspace/spi/mappers/workspace-domain.mapper';

import type { ListWorkspacesModel } from '@modules/workspace/domain/models/list-workspaces.model';
import type { PersistWorkspaceModel } from '@modules/workspace/domain/models/persist-workspace.model';
import type { WorkspaceModel } from '@modules/workspace/domain/models/workspace.model';
import type { WorkspacePort } from '@modules/workspace/domain/ports/workspace.port';

@Injectable()
export class WorkspaceAdapter implements WorkspacePort {
  async create(model: PersistWorkspaceModel): Promise<WorkspaceModel> {
    const db = getDb();
    const createEntity = CreateWorkspaceEntityMapper.toEntity(model);
    const [created] = await db
      .insert(workspacesTable)
      .values(createEntity)
      .returning();

    return WorkspaceDomainMapper.toModel(created);
  }

  async findByName(name: string): Promise<WorkspaceModel | null> {
    const db = getDb();
    const [workspace] = await db
      .select()
      .from(workspacesTable)
      .where(eq(workspacesTable.name, name))
      .limit(1);

    return workspace ? WorkspaceDomainMapper.toModel(workspace) : null;
  }

  async findBySlug(slug: string) {
    const db = getDb();
    const [workspace] = await db
      .select()
      .from(workspacesTable)
      .where(eq(workspacesTable.slug, slug))
      .limit(1);

    return workspace ? WorkspaceDomainMapper.toModel(workspace) : null;
  }

  async findByEmail(email: string): Promise<WorkspaceModel | null> {
    const db = getDb();
    const [workspace] = await db
      .select()
      .from(workspacesTable)
      .where(eq(workspacesTable.email, email))
      .limit(1);

    return workspace ? WorkspaceDomainMapper.toModel(workspace) : null;
  }

  async list(page: number, limit: number): Promise<ListWorkspacesModel> {
    const db = getDb();
    const offset = (page - 1) * limit;
    const workspaces = await db
      .select()
      .from(workspacesTable)
      .orderBy(desc(workspacesTable.createdAt))
      .limit(limit + 1)
      .offset(offset);

    const hasNext = workspaces.length > limit;
    const paginatedItems = hasNext ? workspaces.slice(0, limit) : workspaces;

    return {
      items: paginatedItems.map((workspace) =>
        WorkspaceDomainMapper.toModel(workspace),
      ),
      hasNext,
    };
  }

  async findById(id: string): Promise<WorkspaceModel | null> {
    const db = getDb();
    const [workspace] = await db
      .select()
      .from(workspacesTable)
      .where(eq(workspacesTable.id, id))
      .limit(1);

    return workspace ? WorkspaceDomainMapper.toModel(workspace) : null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<boolean> {
    const db = getDb();
    const updated = await db
      .update(workspacesTable)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(workspacesTable.id, id))
      .returning({ id: workspacesTable.id });

    return updated.length > 0;
  }

  async updateStatus(
    id: string,
    status: WorkspaceModel['status'],
  ): Promise<WorkspaceModel | null> {
    const db = getDb();
    const [updated] = await db
      .update(workspacesTable)
      .set({ status, updatedAt: new Date() })
      .where(eq(workspacesTable.id, id))
      .returning();

    return updated ? WorkspaceDomainMapper.toModel(updated) : null;
  }

  async deleteById(id: string): Promise<boolean> {
    const db = getDb();
    const deleted = await db
      .delete(workspacesTable)
      .where(eq(workspacesTable.id, id))
      .returning({ id: workspacesTable.id });

    return deleted.length > 0;
  }
}
