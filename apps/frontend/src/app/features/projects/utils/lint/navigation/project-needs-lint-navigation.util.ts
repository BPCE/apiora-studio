import type { ProjectLintDiagnosticResponse } from '@apiora/contracts';

import { APIORA_NEEDS_EXTENSION_KEY } from '@apiora/studio-spec';

import { buildLintHaystack, includesToken } from '../core/project-lint-text.util';

export type ProjectNeedsLintFieldId =
  | 'needs-whos'
  | 'needs-whos-users'
  | 'needs-whos-applications'
  | `what-${number}`
  | `needs-what-${number}-row-${number}-how`
  | `needs-what-${number}-row-${number}-inputs`
  | `needs-what-${number}-row-${number}-outputs`
  | `needs-what-${number}-row-${number}-goal`;

export type NeedsLintNavigationWhatContext = ReadonlyArray<{
  readonly what: string;
  readonly rows: ReadonlyArray<{
    readonly how: string;
    readonly inputs: string;
    readonly outputs: string;
    readonly goal: string;
  }>;
}>;

const NEED_ROW_FIELD_SUFFIXES = ['how', 'inputs', 'outputs', 'goal'] as const;

type NeedRowFieldSuffix = (typeof NEED_ROW_FIELD_SUFFIXES)[number];

const NEEDS_EXTENSION_TOKEN = APIORA_NEEDS_EXTENSION_KEY.toLowerCase();

const isWhatsArrayPath = (path: string): boolean => /\/whats\/?$/.test(path);

const rowFieldId = (
  whatIndex: number,
  rowIndex: number,
  field: NeedRowFieldSuffix,
): ProjectNeedsLintFieldId =>
  `needs-what-${whatIndex}-row-${rowIndex}-${field}` as ProjectNeedsLintFieldId;

const firstEmptyRowField = (
  row: NeedsLintNavigationWhatContext[number]['rows'][number],
): NeedRowFieldSuffix | null =>
  NEED_ROW_FIELD_SUFFIXES.find((field) => !row[field].trim()) ?? null;

const countFilledRowFields = (
  row: NeedsLintNavigationWhatContext[number]['rows'][number],
): number => NEED_ROW_FIELD_SUFFIXES.filter((field) => row[field].trim()).length;

const whatBlockHasContent = (
  block: NeedsLintNavigationWhatContext[number],
): boolean =>
  !!block.what.trim() ||
  block.rows.some(
    (row) =>
      row.how.trim() ||
      row.inputs.trim() ||
      row.outputs.trim() ||
      row.goal.trim(),
  );

const findFirstIncompleteNeedRowFieldIdInBlock = (
  whatIndex: number,
  block: NeedsLintNavigationWhatContext[number],
): ProjectNeedsLintFieldId | null => {
  let bestCandidate: ProjectNeedsLintFieldId | null = null;
  let bestFilledCount = -1;

  const rows = block.rows ?? [];
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    const filledCount = countFilledRowFields(row);
    const firstEmpty = firstEmptyRowField(row);
    if (!firstEmpty) {
      continue;
    }

    const candidate = rowFieldId(whatIndex, rowIndex, firstEmpty);
    if (filledCount > bestFilledCount) {
      bestCandidate = candidate;
      bestFilledCount = filledCount;
    }
  }

  if (bestCandidate) {
    return bestCandidate;
  }

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const firstEmpty = firstEmptyRowField(rows[rowIndex]);
    if (firstEmpty) {
      return rowFieldId(whatIndex, rowIndex, firstEmpty);
    }
  }

  return null;
};

export const findFirstInvalidStartedWhatFieldId = (
  whats: NeedsLintNavigationWhatContext,
  preferredWhatIndex?: number,
): ProjectNeedsLintFieldId | null => {
  const indices =
    preferredWhatIndex === undefined
      ? whats.map((_, index) => index)
      : [preferredWhatIndex];

  for (const whatIndex of indices) {
    const block = whats[whatIndex];
    if (!block || !whatBlockHasContent(block)) {
      continue;
    }

    if (!block.what.trim()) {
      return `what-${whatIndex}` as ProjectNeedsLintFieldId;
    }

    const incompleteRow = findFirstIncompleteNeedRowFieldIdInBlock(whatIndex, block);
    if (incompleteRow) {
      return incompleteRow;
    }
  }

  return null;
};

export const findFirstIncompleteNeedRowFieldId = (
  whats: NeedsLintNavigationWhatContext,
): ProjectNeedsLintFieldId => {
  for (let whatIndex = 0; whatIndex < whats.length; whatIndex += 1) {
    const incompleteRow = findFirstIncompleteNeedRowFieldIdInBlock(whatIndex, whats[whatIndex]);
    if (incompleteRow) {
      return incompleteRow;
    }
  }

  return 'needs-what-0-row-0-how';
};

export const isNeedsLintDiagnostic = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): boolean => {
  const path = diagnostic.path.trim().toLowerCase();
  const code = diagnostic.code.trim().toLowerCase();
  const haystack = buildLintHaystack(diagnostic);

  return (
    path.includes(NEEDS_EXTENSION_TOKEN) ||
    includesToken(haystack, NEEDS_EXTENSION_TOKEN) ||
    code.startsWith('needs-') ||
    code.startsWith('apiora-needs-')
  );
};

export const resolveNeedsFormFieldId = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
  whats?: NeedsLintNavigationWhatContext,
): ProjectNeedsLintFieldId | null => {
  if (!isNeedsLintDiagnostic(diagnostic)) {
    return null;
  }

  const code = diagnostic.code.trim().toLowerCase();
  const path = diagnostic.path.trim().toLowerCase();
  const message = diagnostic.message.trim().toLowerCase();

  if (code === 'apiora-needs-whos-required') {
    return 'needs-whos';
  }

  if (code === 'apiora-needs-what-required') {
    const indexedWhat = path.match(/whats\/(\d+)(?:\/what)?$/);
    if (indexedWhat) {
      return `what-${Number(indexedWhat[1])}` as ProjectNeedsLintFieldId;
    }
    return 'what-0';
  }

  if (code === 'apiora-needs-whats-item-valid') {
    const indexedWhat = path.match(/whats\/(\d+)/);
    const whatIndex = indexedWhat ? Number(indexedWhat[1]) : undefined;
    if (whats?.length) {
      const focused = findFirstInvalidStartedWhatFieldId(whats, whatIndex);
      if (focused) {
        return focused;
      }
    }
    if (whatIndex !== undefined) {
      return `what-${whatIndex}` as ProjectNeedsLintFieldId;
    }
    return 'what-0';
  }

  if (code === 'apiora-needs-complete-row-required' && !path.includes('/rows/')) {
    if (whats?.length) {
      return findFirstIncompleteNeedRowFieldId(whats);
    }
    return 'needs-what-0-row-0-how';
  }

  const rowGoalMatch = path.match(/whats\/(\d+)\/rows\/(\d+)\/goal/);
  if (rowGoalMatch) {
    return `needs-what-${rowGoalMatch[1]}-row-${rowGoalMatch[2]}-goal` as ProjectNeedsLintFieldId;
  }

  const rowOutputsMatch = path.match(/whats\/(\d+)\/rows\/(\d+)\/outputs/);
  if (rowOutputsMatch) {
    return `needs-what-${rowOutputsMatch[1]}-row-${rowOutputsMatch[2]}-outputs` as ProjectNeedsLintFieldId;
  }

  const rowInputsMatch = path.match(/whats\/(\d+)\/rows\/(\d+)\/inputs/);
  if (rowInputsMatch) {
    return `needs-what-${rowInputsMatch[1]}-row-${rowInputsMatch[2]}-inputs` as ProjectNeedsLintFieldId;
  }

  const rowHowMatch = path.match(/whats\/(\d+)\/rows\/(\d+)\/how/);
  if (rowHowMatch) {
    return `needs-what-${rowHowMatch[1]}-row-${rowHowMatch[2]}-how` as ProjectNeedsLintFieldId;
  }

  const whatMatch = path.match(/whats\/(\d+)(?:\/what)?$/);
  if (whatMatch) {
    return `what-${Number(whatMatch[1])}` as ProjectNeedsLintFieldId;
  }

  if (isWhatsArrayPath(path)) {
    return 'what-0';
  }

  if (path.includes('/whosusers') || includesToken(message, 'whos users')) {
    return 'needs-whos-users';
  }

  if (path.includes('/whosapplications') || includesToken(message, 'whos applications')) {
    return 'needs-whos-applications';
  }

  if (path.includes('/whos') || includesToken(message, ' whos')) {
    return 'needs-whos';
  }

  const genericWhatMatch = path.match(/whats\/(\d+)/);
  if (genericWhatMatch) {
    return `what-${Number(genericWhatMatch[1])}` as ProjectNeedsLintFieldId;
  }

  return null;
};
