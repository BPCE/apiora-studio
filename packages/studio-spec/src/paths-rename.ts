import { jsonPointerToSegments, spectralPathToJsonPointer } from '@apiora/oas-diagnostics';
import { isAlias, isMap, isPair, isScalar, isSeq, parseDocument, visit } from 'yaml';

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
    const changes = [{ range: key.range, value: to }];
    const references: string[][] = [];
    visit(current, {
      Pair(_, pair, ancestors) {
        const name = isScalar(pair.key) ? pair.key.value : null;
        if (name !== '$ref' && name !== 'operationRef') return;
        const target = isAlias(pair.value) ? pair.value.resolve(current) : pair.value;
        if (!isScalar(target) || typeof target.value !== 'string') return;
        const segments = jsonPointerToSegments(target.value, 'uri-fragment');
        if (!segments || segments[0] !== 'paths' || segments[1] !== from) return;
        if (ancestors.some((node) => isMap(node) && node.has('$id'))) return;
        if (
          target !== pair.value ||
          target.anchor ||
          !target.range ||
          ancestors.some((node) => (isMap(node) || isSeq(node)) && node.anchor)
        ) {
          throw new Error('Cannot rewrite a shared path reference.');
        }
        // Anchors inside examples or extensions may be used by a public Path Item.
        // Check shared nodes before skipping opaque payloads.
        const keys = ancestors.filter(isPair).map((item) => String(item.key));
        if (
          keys.some(
            (key, index) =>
              (key.startsWith('x-') &&
                !['links', 'pathItems', 'callbacks', 'webhooks'].includes(keys[index - 1] ?? '')) ||
              ['example', 'const', 'enum'].includes(key) ||
              (key === 'value' && keys.includes('examples')) ||
              (key === 'default' && keys[index - 1] !== 'responses'),
          )
        )
          return;
        segments[1] = to;
        references.push(segments);
        const pointer = spectralPathToJsonPointer(segments);
        const value = pointer
          .split('/')
          .map((token, index) => (index ? encodeURIComponent(token) : token))
          .join('/');
        changes.push({ range: target.range, value });
      },
    });
    const endpoints = current.getIn([APIORA_ENDPOINTS_EXTENSION_KEY, 'endpoints'], true);
    if (isSeq(endpoints)) {
      for (const endpoint of endpoints.items) {
        if (!isMap(endpoint)) return null;
        const path = endpoint.get('path', true);
        if (!isScalar(path) || path.value !== from) continue;
        if (!path.range || path.anchor) return null;
        changes.push({ range: path.range, value: to });
      }
    }
    let persistedYaml = source;
    for (const {
      range: [start, end],
      value,
    } of changes.sort((a, b) => b.range[0] - a.range[0])) {
      if (source.slice(start, end).includes('\n')) return null;
      persistedYaml =
        persistedYaml.slice(0, start) + JSON.stringify(value) + persistedYaml.slice(end);
    }
    const updated = parseDocument(persistedYaml);
    if (references.some((path) => !updated.hasIn(path))) return null;
    const yamlDocument = ModelingYamlDocument.fromMutation(persistedYaml, updated);
    const renamed: OpenApiDocument = updated.toJS({ maxAliasCount: 100 });
    if (!Object.hasOwn(renamed.paths, to) || Object.hasOwn(renamed.paths, from)) return null;
    return {
      doc: omitApioraStudioExtensions(renamed),
      persistedYaml,
      exportYaml: stripApioraStudioExtensionsFromYaml(persistedYaml),
      yamlDocument,
    };
  } catch {
    return null;
  }
}
