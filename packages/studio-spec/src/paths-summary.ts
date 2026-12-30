import { isMap, isSeq } from 'yaml';
import { renderFormMutation } from './form-source';
import { ModelingYamlDocument } from './modeling-yaml-document';
import type { ModelingYamlEditResult } from './modeling-yaml-edit';
import { mergeModelingStudioYaml } from './modeling-yaml-paths';
import { stripApioraStudioExtensionsFromYaml } from './info';
import type { OpenApiDocument } from './info';
import type { OpenApiPathRowForm } from './paths';

/** Edit only existing operation summaries; the caller owns topology-changing form edits. */
export function updateApiPathSummaries(
  entry: { doc: OpenApiDocument; exportYaml: string; persistedYaml: string },
  rows: OpenApiPathRowForm[],
  snapshot?: ModelingYamlDocument,
): ModelingYamlEditResult | null {
  try {
    const source = mergeModelingStudioYaml(entry.exportYaml, entry.persistedYaml);
    const current = snapshot?.source === source ? snapshot : ModelingYamlDocument.parse(source);
    const document = current.fork();
    const paths = { ...entry.doc.paths };
    let changed = false;
    for (const row of rows) {
      const method = row.method.toLowerCase();
      const item = paths[row.path];
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const pathItem = item as Record<string, unknown>;
      const operation = pathItem[method];
      if (!operation || typeof operation !== 'object' || Array.isArray(operation)) return null;
      const record = operation as Record<string, unknown>;
      const summary = row.action.trim() || `${row.method} ${row.path}`;
      if (summary === String(record['summary'] ?? '')) continue;
      const path = ['paths', row.path, method, 'summary'];
      if (
        current.safety.readOnlyPaths.some(
          (protectedPath) =>
            protectedPath.length <= path.length &&
            protectedPath.every((key, index) => path[index] === key),
        )
      )
        return null;
      document.setIn(path, summary);
      const endpoints = document.getIn(['x-apiora-endpoints', 'endpoints'], true);
      if (isSeq(endpoints)) {
        const matches = endpoints.items.flatMap((endpoint, index) =>
          isMap(endpoint) &&
          endpoint.get('path') === row.path &&
          String(endpoint.get('method')).toLowerCase() === method
            ? [index]
            : [],
        );
        if (matches.length > 1) return null;
        const index = matches[0];
        if (index !== undefined) {
          const action = ['x-apiora-endpoints', 'endpoints', index, 'action'];
          if (
            current.safety.readOnlyPaths.some((prefix) =>
              prefix.every((key, i) => action[i] === key),
            )
          )
            return null;
          document.setIn(action, summary);
        }
      }
      paths[row.path] = { ...pathItem, [method]: { ...record, summary } };
      changed = true;
    }
    if (!changed) return null;
    const persistedYaml = renderFormMutation(source, document);
    return {
      doc: { ...entry.doc, paths },
      exportYaml: stripApioraStudioExtensionsFromYaml(persistedYaml),
      persistedYaml,
      yamlDocument: ModelingYamlDocument.fromMutation(persistedYaml, document),
    };
  } catch {
    return null;
  }
}
