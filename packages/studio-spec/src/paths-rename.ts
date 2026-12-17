import { isMap, isScalar, isSeq, parseDocument } from 'yaml';

import { APIORA_ENDPOINTS_EXTENSION_KEY } from './endpoints-types';
import {
  omitApioraStudioExtensions,
  stripApioraStudioExtensionsFromYaml,
  type OpenApiDocument,
} from './info';
import { ModelingYamlDocument } from './modeling-yaml-document';
import type { ModelingYamlEditResult } from './modeling-yaml-edit';

/** Rename the Path Item as a unit. Ranges must come from this source, never a mutated AST. */
export function renameApiPath(
  doc: OpenApiDocument,
  source: string,
  from: string,
  to: string,
): ModelingYamlEditResult | null {
  if (
    !from ||
    !to.startsWith('/') ||
    !Object.hasOwn(doc.paths, from) ||
    Object.hasOwn(doc.paths, to)
  )
    return null;
  try {
    const current = parseDocument(source);
    const paths = current.get('paths', true);
    if (current.errors.length || !isMap(paths) || paths.anchor || paths.has(to)) return null;
    const key = paths.items.find((pair) => isScalar(pair.key) && pair.key.value === from)?.key;
    if (!isScalar(key) || key.anchor || !key.range) return null;
    const ranges = [key.range];
    const endpoints = current.getIn([APIORA_ENDPOINTS_EXTENSION_KEY, 'endpoints'], true);
    if (isSeq(endpoints)) {
      for (const endpoint of endpoints.items) {
        if (!isMap(endpoint)) return null;
        const path = endpoint.get('path', true);
        if (!isScalar(path) || path.value !== from) continue;
        if (!path.range || path.anchor) return null;
        ranges.push(path.range);
      }
    }
    let persistedYaml = source;
    for (const [start, end] of ranges.sort((a, b) => b[0] - a[0])) {
      persistedYaml = persistedYaml.slice(0, start) + JSON.stringify(to) + persistedYaml.slice(end);
    }
    const yamlDocument = ModelingYamlDocument.parse(persistedYaml);
    const renamed = Object.fromEntries(
      Object.entries(doc.paths).map(([name, item]) => [name === from ? to : name, item]),
    );
    return {
      doc: omitApioraStudioExtensions({ ...doc, paths: renamed }),
      persistedYaml,
      exportYaml: stripApioraStudioExtensionsFromYaml(persistedYaml),
      yamlDocument,
    };
  } catch {
    return null;
  }
}
