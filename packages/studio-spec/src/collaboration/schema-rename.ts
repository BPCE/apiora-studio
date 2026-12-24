import { isMap, isScalar } from 'yaml';
import type { ModelingYamlDocument } from '../modeling-yaml-document';
import { modelingSchemaReferencePaths } from '../modeling-schema-reference-paths';
import { renameModelingSchemaRef } from '../modeling-schema-ref';

// Narrow lexical adapter. Refuse aliases, escaped spellings and complex keys
// rather than dumping a new representation of unrelated Studio data.
export function renameSchema(snapshot: ModelingYamlDocument, from: string, to: string) {
  if (
    ![from, to].every((name) => /^[A-Za-z_][\w.-]*$/.test(name)) ||
    snapshot.safety.readOnlyPaths.some((path) => !String(path[0]).startsWith('x-'))
  )
    return null;
  const doc = snapshot.fork();
  const schemas = doc.getIn(doc.has('swagger') ? ['definitions'] : ['components', 'schemas'], true);
  if (/^(true|false|null)$/i.test(to) || !isMap(schemas) || schemas.has(to)) return null;
  const key = schemas.items.find((pair) => isScalar(pair.key) && pair.key.value === from)?.key;
  const refs = modelingSchemaReferencePaths(doc.toJS({ maxAliasCount: 100 }), from);
  const edits: { start: number; end: number; value: string }[] = [];
  for (const node of [key, ...refs.map((path) => doc.getIn(path, true))]) {
    if (!isScalar(node) || !node.range || typeof node.value !== 'string' || node.anchor)
      return null;
    const [start, end] = node.range;
    const raw = snapshot.source.slice(start, end);
    const quote = raw.startsWith('"') ? '"' : raw.startsWith("'") ? "'" : '';
    if (raw !== quote + node.value + quote) return null;
    const value = node === key ? to : renameModelingSchemaRef(node.value, from, to);
    if (value === node.value) return null;
    edits.push({ start, end, value: quote + value + quote });
  }
  const parts: string[] = [];
  let cursor = 0;
  for (const { start, end, value } of edits.sort((a, b) => a.start - b.start)) {
    if (start < cursor) return null;
    parts.push(snapshot.source.slice(cursor, start), value);
    cursor = end;
  }
  parts.push(snapshot.source.slice(cursor));
  return parts.join('');
}
