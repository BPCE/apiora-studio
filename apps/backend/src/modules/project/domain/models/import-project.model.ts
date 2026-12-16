import type { ProjectType } from '@common/consts/project.const';

export interface ImportProjectModel {
  expectedRevision?: bigint;
  saveRequestId?: string;
  workspaceId: string;
  content: string;
  title?: string;
  projectId?: string;
  projectType: ProjectType;
}
