import type {
  ProjectStep,
  ProjectType,
  SpecFamily,
} from '@common/consts/project.const';

export interface ProjectModel {
  id: string;
  specRevision?: bigint;
  workspaceId: string;
  title: string;
  slug: string;
  description: string;
  projectType: ProjectType;
  specFamily: SpecFamily;
  specVersion: string;
  documentVersion: string;
  currentStep: ProjectStep;
  /** Null = use platform default ruleset at lint time. */
  activeRulesetId: string | null;
  createdAt: Date;
  updatedAt: Date;
}
