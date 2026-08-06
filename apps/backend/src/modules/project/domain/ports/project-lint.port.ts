import type { PersistProjectLintModel } from '../models/persist-project-lint.model';
import type { ProjectLintModel } from '../models/project-lint.model';

export interface ProjectLintPort {
  findByProjectId(projectId: string): Promise<ProjectLintModel | null>;
  upsert(state: PersistProjectLintModel): Promise<ProjectLintModel>;
  /** Clears cached diagnostics until the next background lint run completes. */
  markPending(projectId: string): Promise<ProjectLintModel>;
}
