import { spectralPathToJsonPointer } from '@apiora/oas-diagnostics';

import { valuesEqual } from './canonicalize';
import type { DiffChange } from './types';

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const pushChange = (
  out: DiffChange[],
  op: DiffChange['op'],
  pathParts: Array<string | number>,
  before?: unknown,
  after?: unknown,
): void => {
  const change: DiffChange = {
    op,
    path: spectralPathToJsonPointer(pathParts),
  };
  if (before !== undefined) {
    change.before = before;
  }
  if (after !== undefined) {
    change.after = after;
  }
  out.push(change);
};

export const collectSemanticChanges = (
  before: unknown,
  after: unknown,
  pathParts: Array<string | number> = [],
  out: DiffChange[] = [],
): DiffChange[] => {
  if (valuesEqual(before, after)) {
    return out;
  }

  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) {
      const nextPath = [...pathParts, key];
      const hadBefore = Object.prototype.hasOwnProperty.call(before, key);
      const hadAfter = Object.prototype.hasOwnProperty.call(after, key);

      if (!hadBefore) {
        pushChange(out, 'add', nextPath, undefined, after[key]);
        continue;
      }
      if (!hadAfter) {
        pushChange(out, 'remove', nextPath, before[key]);
        continue;
      }
      collectSemanticChanges(before[key], after[key], nextPath, out);
    }
    return out;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    const max = Math.max(before.length, after.length);
    for (let index = 0; index < max; index += 1) {
      const nextPath = [...pathParts, index];
      if (index >= before.length) {
        pushChange(out, 'add', nextPath, undefined, after[index]);
        continue;
      }
      if (index >= after.length) {
        pushChange(out, 'remove', nextPath, before[index]);
        continue;
      }
      collectSemanticChanges(before[index], after[index], nextPath, out);
    }
    return out;
  }

  if (before === undefined) {
    pushChange(out, 'add', pathParts, undefined, after);
    return out;
  }
  if (after === undefined) {
    pushChange(out, 'remove', pathParts, before);
    return out;
  }

  pushChange(out, 'replace', pathParts, before, after);
  return out;
};
