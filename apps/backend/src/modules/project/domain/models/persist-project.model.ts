import type {
  ProjectStep,
  ProjectType,
  SpecFamily,
} from '@common/consts/project.const';

export interface PersistProjectModel {
  workspaceId: string;
  title: string;
  slug: string;
  description: string;
  projectType: ProjectType;
  specFamily: SpecFamily;
  specVersion: string;
  documentVersion: string;
  currentStep: ProjectStep;
}
