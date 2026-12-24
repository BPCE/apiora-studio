import type { ModelingYamlDocument } from '../modeling-yaml-document';
import { changedText } from './source-edits';

export type VisibleProjection = {
  readonly snapshot: ModelingYamlDocument;
  readonly text: string;
  readonly removed: readonly { offset: number; length: number }[];
};

// The lazy projection owns a distinct snapshot for each observation, even
// after undo or on another replica with identical text and clock.
export function patchVisibleLine(
  snapshot: ModelingYamlDocument,
  before: VisibleProjection,
  visible: string,
) {
  if (before.snapshot !== snapshot) return null;
  const edit = changedText(before.text, visible);
  if (/[\r\n]/.test(edit.before + edit.after)) return null;
  if (
    before.removed.some(
      (gap) =>
        gap.offset === edit.offset &&
        (edit.offset === before.text.length ||
          (before.text[edit.offset - 1] !== '\n' && edit.offset !== 0)),
    )
  )
    return null;
  let index = edit.offset;
  for (const gap of before.removed) {
    if (gap.offset <= edit.offset) index += gap.length;
    else if (gap.offset < edit.offset + edit.before.length) return null;
  }
  const source = snapshot.source;
  if (source.slice(index, index + edit.before.length) !== edit.before) return null;
  return source.slice(0, index) + edit.after + source.slice(index + edit.before.length);
}
