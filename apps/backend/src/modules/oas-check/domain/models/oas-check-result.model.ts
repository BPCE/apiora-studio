export interface OasCheckProblemModel {
  severity: 'error' | 'warn' | 'info';
  code: string;
  message: string;
  path?: string;
  line?: number;
  column?: number;
}

export interface OasCheckResultModel {
  ok: boolean;
  summary: {
    error: number;
    warn: number;
    info: number;
  };
  problems: OasCheckProblemModel[];
  problemsTruncated: boolean;
  rulesetId: string | null;
}
