import type { DiffLinePair } from './types';

type MyersEdit =
  | { kind: 'equal'; text: string }
  | { kind: 'delete'; text: string }
  | { kind: 'insert'; text: string };

const MAX_MYERS_COST = 20_000;

const backtrack = (
  a: string[],
  b: string[],
  trace: number[][],
  offset: number,
): MyersEdit[] => {
  const edits: MyersEdit[] = [];
  let x = a.length;
  let y = b.length;

  for (let d = trace.length - 1; d >= 0; d -= 1) {
    const v = trace[d];
    if (!v) {
      continue;
    }

    const k = x - y;
    const down =
      k === -d || (k !== d && (v[offset + k - 1] ?? -1) < (v[offset + k + 1] ?? -1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = v[offset + prevK] ?? 0;
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      x -= 1;
      y -= 1;
      const text = a[x];
      if (text !== undefined) {
        edits.push({ kind: 'equal', text });
      }
    }

    if (d === 0) {
      break;
    }

    if (x === prevX) {
      y -= 1;
      const text = b[y];
      if (text !== undefined) {
        edits.push({ kind: 'insert', text });
      }
    } else {
      x -= 1;
      const text = a[x];
      if (text !== undefined) {
        edits.push({ kind: 'delete', text });
      }
    }
  }

  edits.reverse();
  return edits;
};

const myersEdits = (a: string[], b: string[]): MyersEdit[] | null => {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  if (max === 0) {
    return [];
  }
  if (max > MAX_MYERS_COST) {
    return null;
  }

  const offset = max;
  const v = new Array<number>(2 * max + 1).fill(0);
  const trace: number[][] = [];
  v[offset + 1] = 0;

  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0))) {
        x = v[offset + k + 1] ?? 0;
      } else {
        x = (v[offset + k - 1] ?? 0) + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        return backtrack(a, b, trace, offset);
      }
    }
  }

  return null;
};

const fallbackEdits = (a: string[], b: string[]): MyersEdit[] => {
  const edits: MyersEdit[] = [];
  for (const text of a) {
    edits.push({ kind: 'delete', text });
  }
  for (const text of b) {
    edits.push({ kind: 'insert', text });
  }
  return edits;
};

const emptyCell = (): DiffLinePair['left'] => ({
  number: null,
  text: '',
  kind: 'empty',
});

export const alignLinePairs = (oldText: string, newText: string): DiffLinePair[] => {
  const oldLines = oldText.length ? oldText.split('\n') : [];
  const newLines = newText.length ? newText.split('\n') : [];
  const edits = myersEdits(oldLines, newLines) ?? fallbackEdits(oldLines, newLines);
  const pairs: DiffLinePair[] = [];

  let oldNumber = 1;
  let newNumber = 1;
  let index = 0;

  while (index < edits.length) {
    const edit = edits[index];
    if (!edit) {
      break;
    }

    if (edit.kind === 'equal') {
      pairs.push({
        left: { number: oldNumber, text: edit.text, kind: 'context' },
        right: { number: newNumber, text: edit.text, kind: 'context' },
      });
      oldNumber += 1;
      newNumber += 1;
      index += 1;
      continue;
    }

    const deleted: string[] = [];
    const inserted: string[] = [];
    while (index < edits.length && edits[index]?.kind === 'delete') {
      const text = edits[index]?.text;
      if (text !== undefined) {
        deleted.push(text);
      }
      index += 1;
    }
    while (index < edits.length && edits[index]?.kind === 'insert') {
      const text = edits[index]?.text;
      if (text !== undefined) {
        inserted.push(text);
      }
      index += 1;
    }

    const rows = Math.max(deleted.length, inserted.length);
    for (let row = 0; row < rows; row += 1) {
      const leftText = deleted[row];
      const rightText = inserted[row];
      pairs.push({
        left:
          leftText === undefined
            ? emptyCell()
            : { number: oldNumber++, text: leftText, kind: 'removed' },
        right:
          rightText === undefined
            ? emptyCell()
            : { number: newNumber++, text: rightText, kind: 'added' },
      });
    }
  }

  return pairs;
};
