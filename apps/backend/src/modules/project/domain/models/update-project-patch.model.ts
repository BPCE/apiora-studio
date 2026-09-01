import type { ProjectStep } from '@common/consts/project.const';

export interface UpdateProjectPatchModel {
  title?: string;
  slug?: string;
  description?: string;
  currentStep?: ProjectStep;
  specVersion?: string;
  documentVersion?: string;
  activeRulesetId?: string | null;
}
