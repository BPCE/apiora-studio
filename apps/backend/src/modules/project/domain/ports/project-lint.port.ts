import type {
  ProjectLintDiagnosticsQuery,
  ProjectLintDiagnosticsResponse,
  ProjectLintResponse,
} from '@apiora/contracts';

import type { PersistProjectLintModel } from '../models/persist-project-lint.model';
import type { ProjectLintModel } from '../models/project-lint.model';

export type ProjectLintSummaryRead =
  | { notModified: true; etag: string; body?: never }
  | { notModified: false; etag: string; body: ProjectLintResponse };

export interface ProjectLintPort {
  readSummary(
    workspaceId: string,
    projectId: string,
    etag?: string,
  ): Promise<ProjectLintSummaryRead>;
  readDiagnostics(
    workspaceId: string,
    projectId: string,
    query: ProjectLintDiagnosticsQuery,
  ): Promise<ProjectLintDiagnosticsResponse>;
  findByProjectId(projectId: string): Promise<ProjectLintModel | null>;
  upsert(state: PersistProjectLintModel): Promise<ProjectLintModel>;
  /** Clears cached diagnostics until the next background lint run completes. */
  markPending(projectId: string): Promise<ProjectLintModel>;
}
