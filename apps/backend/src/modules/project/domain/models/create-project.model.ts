import type { ProjectType } from '@common/consts/project.const';

export interface CreateProjectModel {
  workspaceId: string;
  title: string;
  projectType: ProjectType;
  specVersion: string;
}
