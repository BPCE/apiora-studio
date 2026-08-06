export type ProjectLintSeverity = 'error' | 'warn' | 'info' | 'hint';

export interface ProjectLintDiagnosticModel {
  severity: ProjectLintSeverity;
  code: string;
  path: string;
  message: string;
}
