import type { ListProjectsModel } from '../models/list-projects.model';
import type { PersistProjectModel } from '../models/persist-project.model';
import type { ProjectModel } from '../models/project.model';
import type { UpdateProjectPatchModel } from '../models/update-project-patch.model';

export interface ProjectPort {
  create(project: PersistProjectModel): Promise<ProjectModel>;
  findByIdentity(
    workspaceId: string,
    slug: string,
    specVersion: string,
    documentVersion: string,
  ): Promise<ProjectModel | null>;
  findById(
    workspaceId: string,
    projectId: string,
  ): Promise<ProjectModel | null>;
  update(
    workspaceId: string,
    projectId: string,
    patch: UpdateProjectPatchModel,
  ): Promise<ProjectModel | null>;
  delete(workspaceId: string, projectId: string): Promise<boolean>;
  list(
    workspaceId: string,
    page: number,
    limit: number,
  ): Promise<ListProjectsModel>;
}
