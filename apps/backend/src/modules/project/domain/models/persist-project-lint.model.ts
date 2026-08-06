import type { ProjectLintDiagnosticModel } from './project-lint-diagnostic.model';

export interface PersistProjectLintModel {
  projectId: string;
  lintedAt: Date;
  hasErrors: boolean;
  diagnostics: ProjectLintDiagnosticModel[];
  rulesetId: string | null;
}
