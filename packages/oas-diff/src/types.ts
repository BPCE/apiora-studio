export type DiffOp = 'add' | 'remove' | 'replace';

export interface DiffChange {
  op: DiffOp;
  path: string;
  before?: unknown;
  after?: unknown;
}

export type DiffLineKind = 'context' | 'added' | 'removed' | 'empty';

export interface DiffLineCell {
  number: number | null;
  text: string;
  kind: DiffLineKind;
}

export interface DiffLinePair {
  left: DiffLineCell;
  right: DiffLineCell;
}

export interface DiffSummary {
  added: number;
  removed: number;
  changed: number;
}

export type DiffOpenApiResult =
  | {
      ok: false;
      error: string;
    }
  | {
      ok: true;
      identical: boolean;
      summary: DiffSummary;
      changes: DiffChange[];
      lines: DiffLinePair[];
    };
