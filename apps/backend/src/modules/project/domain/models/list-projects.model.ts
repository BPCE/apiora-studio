import type { ProjectModel } from './project.model';

export interface ListProjectsModel {
  items: ProjectModel[];
  hasNext: boolean;
}
