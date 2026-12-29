import { isOpenApiStudioContentTooLarge } from '@apiora/contracts';
import { isMap, isNode, isScalar, parseDocument } from 'yaml';

import { mergeModelingStudioYaml } from './modeling-yaml-paths';
import { ModelingYamlDocument } from './modeling-yaml-document';
import { reorderModelingDocument, reorderModelingYaml } from './modeling-yaml-order';
import { stripApioraStudioExtensionsFromYaml } from './info';
import { OPENAPI_HTTP_METHODS } from './paths';
import type { OpenApiDocument } from './info';

export interface ApiPathOrderTarget {
  method: string;
  path: string;
}

/** Methods remain attached to their Path Item; cross-path moves reorder whole groups. */
export function reorderApiPaths(
  entry: { doc: OpenApiDocument; exportYaml: string; persistedYaml: string },
  from: ApiPathOrderTarget,
  to: ApiPathOrderTarget,
  snapshot?: ModelingYamlDocument,
): {
  doc: OpenApiDocument;
  exportYaml: string;
  persistedYaml: string;
  yamlDocument: ModelingYamlDocument;
} | null {
  if (!from.path || !to.path) return null;
  const paths = entry.doc.paths;
  for (const target of [from, to]) {
    if (!OPENAPI_HTTP_METHODS.some((method) => method === target.method.toUpperCase())) return null;
    const item = paths?.[target.path];
    if (!item || typeof item !== 'object' || !(target.method.toLowerCase() in item)) return null;
  }
  const samePath = from.path === to.path;
  const path = samePath ? ['paths', from.path] : ['paths'];
  const sourceKey = samePath ? from.method.toLowerCase() : from.path;
  const targetKey = samePath ? to.method.toLowerCase() : to.path;
  if (sourceKey === targetKey) return null;
  try {
    const source = mergeModelingStudioYaml(entry.exportYaml, entry.persistedYaml);
    const result = reorderModelingYaml(source, path, sourceKey, targetKey, [], snapshot);
    if (!result) return null;
    // Serialization may expand comments or whitespace past the admission boundary.
    // Only attempt a lexical move for an admitted source that would otherwise overflow.
    const preserved =
      isOpenApiStudioContentTooLarge(result.yaml) && !isOpenApiStudioContentTooLarge(source)
        ? moveSourceRows(source, path, sourceKey, targetKey, result.yaml)
        : null;
    const yamlDocument = preserved ?? result.yamlDocument;
    return {
      doc: reorderModelingDocument(entry.doc, path, sourceKey, targetKey) as OpenApiDocument,
      exportYaml: stripApioraStudioExtensionsFromYaml(yamlDocument.source),
      persistedYaml: yamlDocument.source,
      yamlDocument,
    };
  } catch {
    return null;
  }
}

// A mutated snapshot can carry offsets from an older source. Read fresh ranges
// and require the exact same serialization as the validated AST move.
function moveSourceRows(
  source: string,
  path: string[],
  from: string,
  to: string,
  expected: string,
): ModelingYamlDocument | null {
  const parent = parseDocument(source).getIn(path, true);
  if (!isMap(parent) || parent.flow) return null;
  const rows: { key: string; start: number; end: number }[] = [];
  for (const { key, value } of parent.items) {
    if (!isScalar(key) || !key.range || !isNode(value) || !value.range) return null;
    const start = source.lastIndexOf('\n', key.range[0] - 1) + 1;
    if (source.slice(start, key.range[0]).trim()) return null;
    rows.push({ key: String(key.value), start, end: value.range[2] });
  }
  const moving = rows.find((row) => row.key === from);
  const target = rows.find((row) => row.key === to);
  if (!moving || !target) return null;
  const { start, end } = moving;
  const block = source.slice(start, end);
  const candidate =
    start < target.start
      ? source.slice(0, start) + source.slice(end, target.end) + block + source.slice(target.end)
      : source.slice(0, target.start) +
        block +
        source.slice(target.start, start) +
        source.slice(end);
  const document = parseDocument(candidate);
  if (
    document.errors.length ||
    document.toString({ lineWidth: 0, verifyAliasOrder: true }) !== expected
  )
    return null;
  return ModelingYamlDocument.fromMutation(candidate, document);
}
