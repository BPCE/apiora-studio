import { isMap, isScalar } from 'yaml';
import type { ModelingYamlDocument } from '../modeling-yaml-document';
import { changedText } from './source-edits';

// Only edits within a single visible line have an unambiguous mapping here.
// Keep mixed endings, private entries and surrounding comments byte-for-byte.
export function patchVisibleLine(snapshot: ModelingYamlDocument, before: string, visible: string) {
  const doc = snapshot.fork();
  if (!isMap(doc.contents) || doc.contents.flow) return null;
  const source = snapshot.source;

  if (
    before === source &&
    doc.contents.items.some((p) => isScalar(p.key) && String(p.key.value).startsWith('x-apiora-'))
  )
    return null;
  const edit = changedText(before, visible);
  if (/[\r\n]/.test(edit.before + edit.after)) return null;
  const start = before.lastIndexOf('\n', edit.offset - 1) + 1;
  const end = before.indexOf('\n', edit.offset);
  const line = before.slice(start, end < 0 ? undefined : end);
  if (!line || source.indexOf(line) !== source.lastIndexOf(line)) return null;
  const location = source.indexOf(line);
  if (location < 0) return null;
  const index = location + edit.offset - start;
  return source.slice(0, index) + edit.after + source.slice(index + edit.before.length);
}
