import type { ProjectStep } from '@common/consts/project.const';

export interface UpdateProjectModel {
  workspaceId: string;
  projectId: string;
  title?: string;
  currentStep?: ProjectStep;
}
