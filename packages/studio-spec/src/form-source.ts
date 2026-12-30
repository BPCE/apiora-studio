import { isOpenApiStudioContentTooLarge } from '@apiora/contracts';
import { isMap, isScalar, isSeq, parseDocument, stringify } from 'yaml';
import type { Document } from 'yaml';
import { omitApioraStudioExtensions } from './info';
import { ModelingYamlDocument } from './modeling-yaml-document';
import type { ModelingYamlEditResult } from './modeling-yaml-edit';
import type { ModelingYamlPath } from './modeling-yaml-order';
import { stripStudioSourceRanges } from './studio-yaml-source';

export interface FormChange {
  path: ModelingYamlPath;
  before: unknown;
  after: unknown;
  existingOnly?: boolean;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function scalarText(value: unknown, plain: boolean): string {
  if (typeof value !== 'string') return JSON.stringify(value);
  if (
    plain &&
    /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(value) &&
    !/^(?:null|true|false|yes|no|on|off|y|n)$/i.test(value)
  )
    return value;
  return JSON.stringify(value);
}

// A freshly parsed range ends before the trailing comment. Never reuse offsets from a mutated AST.
function scalarEdit(source: string, document: Document, path: ModelingYamlPath, value: unknown) {
  const node = document.getIn(path, true);
  if (
    !isScalar(node) ||
    !node.range ||
    node.anchor ||
    node.tag ||
    value === undefined ||
    typeof value === 'object'
  )
    return;
  const [start, end] = node.range;
  const block = node.type === 'BLOCK_LITERAL' || node.type === 'BLOCK_FOLDED';
  if (block && source.slice(start, end).split('\n')[0]?.includes('#')) return;
  const newline = source[end - 2] === '\r' ? '\r\n' : '\n';
  const suffix = block && source[end - 1] === '\n' ? newline : '';
  return { start, end, text: scalarText(value, node.type === 'PLAIN') + suffix };
}

const needsOptions = {
  lineWidth: 0,
  defaultStringType: 'QUOTE_DOUBLE',
  defaultKeyType: 'PLAIN',
} as const;
function needsDelta(before: Record<string, unknown>, after: Record<string, unknown>) {
  const changed = Object.entries(after).filter(([key, value]) => !equivalent(before[key], value));
  return changed.length ? { apioraNeedsVersion: 1, ...Object.fromEntries(changed) } : undefined;
}

// Apply only the difference between two projections to the current source, not to the
// projection itself. In particular a default supplied by a reader is not a user edit.
export function patchFormSource(source: string, changes: FormChange[]): ModelingYamlEditResult {
  const first = changes[0];
  const nl = source.includes('\r\n') ? '\r\n' : '\n';
  // An appended block needs only the candidate AST when the projection recovers
  // the exact original bytes and the new mapping starts at the insertion offset.
  if (
    changes.length === 1 &&
    first?.path.length === 1 &&
    first.path[0] === 'x-apiora-needs' &&
    !first.existingOnly &&
    record(first.before) &&
    record(first.after) &&
    source.endsWith('\n') &&
    !source.includes('x-apiora-') &&
    !source.includes('\\')
  ) {
    const delta = needsDelta(first.before, first.after);
    if (delta) {
      const candidate =
        source + stringify({ 'x-apiora-needs': delta }, needsOptions).replaceAll('\n', nl);
      const parsed = parseDocument(candidate, { keepSourceTokens: true });
      const key = isMap(parsed.contents) && parsed.contents.items.at(-1)?.key;
      if (
        isScalar(key) &&
        key.range?.[0] === source.length &&
        !parsed.errors.length &&
        !parsed.warnings.length
      ) {
        const yamlDocument = ModelingYamlDocument.fromMutation(candidate, parsed);
        const complete = parsed.toJS({ maxAliasCount: 100 });
        if (
          equivalent(complete['x-apiora-needs'], delta) &&
          stripStudioSourceRanges(candidate, parsed) === source
        )
          return {
            persistedYaml: candidate,
            exportYaml: source,
            doc: omitApioraStudioExtensions(complete),
            yamlDocument,
          };
      }
    }
  }
  const original = parseDocument(source, { keepSourceTokens: true });
  const current = ModelingYamlDocument.fromMutation(source, original);
  const root = original.contents;
  if (!isMap(root) || original.warnings.length) throw Error('Invalid form source');
  const draft = original.clone();
  const edits: { start: number; end: number; text: string }[] = [];
  let structural = false;
  for (const { path, before, after, existingOnly } of changes) {
    if (existingOnly && !original.hasIn(path)) continue;
    if (path[0] === 'x-apiora-needs' && !original.hasIn(path) && record(before) && record(after)) {
      const delta = needsDelta(before, after);
      if (delta) patch(path, undefined, delta);
    } else patch(path, before, after);
  }

  function patch(path: ModelingYamlPath, before: unknown, after: unknown): void {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    if (
      current.safety.readOnlyPaths.some((prefix) =>
        prefix.every((key, index) => path[index] === key),
      )
    )
      throw Error('Shared YAML target');
    const node = original.getIn(path, true);
    if (isMap(node) && record(before) && record(after)) {
      if (node.has('<<')) throw Error('Merged mapping');
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        patch([...path, key], before[key], after[key]);
      }
      return;
    }
    if (
      isSeq(node) &&
      path.length === 2 &&
      path[0] === 'x-apiora-endpoints' &&
      path[1] === 'endpoints' &&
      Array.isArray(before) &&
      Array.isArray(after) &&
      before.length === after.length &&
      before.every((row, i) => row.id === after[i]?.id)
    ) {
      // Private rows can be ordered differently from the derived paths projection.
      before.forEach((row, i) => {
        if (equivalent(row, after[i])) return;
        const indices = node.items.flatMap((item, index) =>
          isMap(item) &&
          item.get('path') === row.path &&
          String(item.get('method')).toLowerCase() === String(row.method).toLowerCase()
            ? [index]
            : [],
        );
        const index = indices[0];
        if (indices.length !== 1 || index === undefined) throw Error('Ambiguous endpoint metadata');
        patch([...path, index], row, after[i]);
      });
      return;
    }
    if (
      isSeq(node) &&
      Array.isArray(before) &&
      Array.isArray(after) &&
      before.length === after.length &&
      before.length === node.items.length
    ) {
      before.forEach((v, i) => patch([...path, i], v, after[i]));
      return;
    }
    if (!path.length) throw Error('Cannot replace root');
    if (
      current.safety.readOnlyPaths.some((prefix) =>
        path.every((key, index) => prefix[index] === key),
      )
    )
      throw Error('Shared YAML subtree');
    const parent = original.getIn(path.slice(0, -1), true);
    if (isMap(parent) && parent.has('<<')) throw Error('Merged mapping');
    if (after === undefined) {
      if (draft.hasIn(path)) {
        draft.deleteIn(path);
        structural = true;
      }
      return;
    }
    const edit = scalarEdit(source, original, path, after);
    if (edit) edits.push(edit);
    else if (
      !node &&
      isMap(parent) &&
      !parent.flow &&
      parent.range &&
      typeof path.at(-1) === 'string'
    ) {
      const key = String(path.at(-1));
      const start = parent.range[0];
      const indent =
        parent === root ? '' : source.slice(source.lastIndexOf('\n', start - 1) + 1, start);
      if (parent === root && /^\.\.\./m.test(source)) throw Error('Explicit end marker');
      const offset = parent === root && source.endsWith('\n') ? source.length : start;
      if (offset !== source.length && !/^ *$/.test(indent)) structural = true;
      else {
        const line = stringify(
          { [key]: after },
          key === 'x-apiora-needs' ? needsOptions : { lineWidth: 0 },
        )
          .trimEnd()
          .replaceAll('\n', nl + indent);
        edits.push({ start: offset, end: offset, text: line + nl + indent });
      }
    } else structural = true;
    draft.setIn(path, draft.createNode(after));
  }
  let persistedYaml = source;
  if (structural) persistedYaml = draft.toString({ lineWidth: 0, verifyAliasOrder: true });
  else
    for (const { start, end, text } of edits.sort((a, b) => b.start - a.start))
      persistedYaml = persistedYaml.slice(0, start) + text + persistedYaml.slice(end);
  const result = parseDocument(persistedYaml, { keepSourceTokens: true });
  const yamlDocument = ModelingYamlDocument.fromMutation(persistedYaml, result);
  const complete = result.toJS({ maxAliasCount: 100 });
  if (result.warnings.length || !equivalent(complete, draft.toJS({ maxAliasCount: 100 })))
    throw Error('Invalid form mutation');
  const exportYaml = stripStudioSourceRanges(persistedYaml, result);
  if (
    exportYaml === persistedYaml &&
    Object.keys(complete).some((key) => key.startsWith('x-apiora-'))
  )
    throw Error('Cannot project private metadata');
  return { persistedYaml, exportYaml, doc: omitApioraStudioExtensions(complete), yamlDocument };
}

function equivalent(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right))
    return left.length === right.length && left.every((item, i) => equivalent(item, right[i]));
  return (
    record(left) &&
    record(right) &&
    Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every((key) => Object.hasOwn(right, key) && equivalent(left[key], right[key]))
  );
}

// Keep the normal domain serializer. Only retry a validated mutation when its
// formatting alone may take an admitted input over a limit.
export function renderFormMutation(source: string, document: Document): string {
  const rendered = document.toString({ lineWidth: 0, verifyAliasOrder: true });
  if (!isOpenApiStudioContentTooLarge(rendered) || isOpenApiStudioContentTooLarge(source))
    return rendered;
  try {
    const before = parseDocument(source).toJS({ maxAliasCount: 100 });
    const after = document.toJS({ maxAliasCount: 100 });
    const result = patchFormSource(source, [{ path: [], before, after }]);
    if (
      !isOpenApiStudioContentTooLarge(result.persistedYaml) &&
      equivalent(result.yamlDocument.fork().toJS(), after)
    )
      return result.persistedYaml;
  } catch {
    // The complete rendered draft must remain available for download.
  }
  return rendered;
}
