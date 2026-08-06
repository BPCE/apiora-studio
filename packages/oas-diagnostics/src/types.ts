export const DIAGNOSTIC_SEVERITIES = ['error', 'warn', 'info', 'hint'] as const;

export type DiagnosticSeverity = (typeof DIAGNOSTIC_SEVERITIES)[number];

export interface OpenApiDiagnostic {
  severity: DiagnosticSeverity;
  code: string;
  path: string;
  message: string;
  line?: number;
  column?: number;
}

export interface LintSummary {
  error: number;
  warn: number;
  info: number;
  hint: number;
}

export interface CheckProblem {
  severity: 'error' | 'warn' | 'info';
  code: string;
  message: string;
  path?: string;
  line?: number;
  column?: number;
}
