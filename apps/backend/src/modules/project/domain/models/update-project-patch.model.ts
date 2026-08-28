import type { ProjectStep } from '@common/consts/project.const';

export interface UpdateProjectPatchModel {
  title?: string;
  slug?: string;
  currentStep?: ProjectStep;
  specVersion?: string;
  activeRulesetId?: string | null;
}
