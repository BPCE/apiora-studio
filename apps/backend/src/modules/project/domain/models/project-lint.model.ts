import type { ProjectLintDiagnosticModel } from './project-lint-diagnostic.model';
import type { ProjectLintSummaryModel } from './project-lint-summary.model';

export interface ProjectLintModel {
  projectId: string;
  status?:
    | 'idle'
    | 'queued'
    | 'running'
    | 'succeeded'
    | 'degraded'
    | 'failed'
    | 'superseded';
  quality?: 'complete' | 'degraded' | 'failed' | null;
  stale?: boolean;
  lintedAt: Date;
  hasErrors: boolean;
  summary: ProjectLintSummaryModel;
  diagnostics: ProjectLintDiagnosticModel[];
  rulesetId: string | null;
}
