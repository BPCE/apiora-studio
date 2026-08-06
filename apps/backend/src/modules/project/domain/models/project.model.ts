import type {
  ProjectStep,
  ProjectType,
  SpecFamily,
} from '@common/consts/project.const';

export interface ProjectModel {
  id: string;
  workspaceId: string;
  title: string;
  slug: string;
  description: string;
  projectType: ProjectType;
  specFamily: SpecFamily;
  specVersion: string;
  documentVersion: string;
  currentStep: ProjectStep;
  createdAt: Date;
  updatedAt: Date;
}
