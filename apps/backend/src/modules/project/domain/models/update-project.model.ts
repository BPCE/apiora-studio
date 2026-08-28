import type { ProjectStep } from '@common/consts/project.const';

export interface UpdateProjectModel {
  workspaceId: string;
  projectId: string;
  title?: string;
  currentStep?: ProjectStep;
  /** Present when the client sent the field (including explicit null). */
  activeRulesetId?: string | null;
}
