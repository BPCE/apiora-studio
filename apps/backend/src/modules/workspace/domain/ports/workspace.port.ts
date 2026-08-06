import type { ListWorkspacesModel } from '../models/list-workspaces.model';
import type { PersistWorkspaceModel } from '../models/persist-workspace.model';
import type { WorkspaceModel } from '../models/workspace.model';

export interface WorkspacePort {
  create(model: PersistWorkspaceModel): Promise<WorkspaceModel>;
  findByName(name: string): Promise<WorkspaceModel | null>;
  findBySlug(slug: string): Promise<WorkspaceModel | null>;
  findByEmail(email: string): Promise<WorkspaceModel | null>;
  list(page: number, limit: number): Promise<ListWorkspacesModel>;
  findById(id: string): Promise<WorkspaceModel | null>;
  updatePasswordHash(id: string, passwordHash: string): Promise<boolean>;
  updateStatus(
    id: string,
    status: WorkspaceModel['status'],
  ): Promise<WorkspaceModel | null>;
  deleteById(id: string): Promise<boolean>;
}
