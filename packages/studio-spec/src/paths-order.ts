import { mergeModelingStudioYaml } from './modeling-yaml-paths';
import type { ModelingYamlDocument } from './modeling-yaml-document';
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
    return {
      doc: reorderModelingDocument(entry.doc, path, sourceKey, targetKey) as OpenApiDocument,
      exportYaml: stripApioraStudioExtensionsFromYaml(result.yaml),
      persistedYaml: result.yaml,
      yamlDocument: result.yamlDocument,
    };
  } catch {
    return null;
  }
}
