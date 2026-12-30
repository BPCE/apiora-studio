import { renderFormMutation } from './form-source';
import { ModelingYamlDocument } from './modeling-yaml-document';
import { inspectModelingGraph } from './modeling-graph-safety';
import { modelingSchemaReferencePaths } from './modeling-schema-reference-paths';
import { renameModelingSchemaRef } from './modeling-schema-ref';
import { prepareModelingRenameProposal } from './modeling-rename-proposal';
import { omitApioraStudioExtensions, stripApioraStudioExtensionsFromYaml } from './info';
import type { OpenApiDocument } from './info';
import { isMap, isSeq } from 'yaml';
import { CORE_SCHEMA, load } from 'js-yaml';

import type { ModelingYamlPath } from './modeling-yaml-order';
import { mergeModelingStudioYaml, modelingEndpointSchemaPath } from './modeling-yaml-paths';

export type ModelingEditContext =
  | { kind: 'model'; rename?: { from: string; to: string } }
  | { kind: 'parameter' }
  | { kind: 'requestBody' | 'response'; key: string | null };

/** A form is a partial projection: only its explicitly owned schema may be patched. */
export interface ModelingYamlEditResult {
  doc: OpenApiDocument;
  yamlDocument: ModelingYamlDocument;
  exportYaml: string;
  persistedYaml: string;
}

export function mutateModelingYaml(
  entry: { exportYaml: string; persistedYaml: string },
  exportYaml: string | OpenApiDocument,
  persistedYaml: string,
  context: ModelingEditContext,
  onRefused?: (message: string) => void,
  snapshot?: ModelingYamlDocument,
): ModelingYamlEditResult | null {
  try {
    const source = mergeModelingStudioYaml(entry.exportYaml, entry.persistedYaml);
    const current = snapshot?.source === source ? snapshot : ModelingYamlDocument.parse(source);
    const document = current.fork();
    const safety = current.safety;
    if (!safety.safe) throw new Error(safety.message ?? 'Unsafe YAML');
    const candidate: unknown =
      typeof exportYaml === 'string'
        ? load(persistedYaml || exportYaml, { schema: CORE_SCHEMA })
        : exportYaml;
    if (
      document.errors.length ||
      !candidate ||
      typeof candidate !== 'object' ||
      Array.isArray(candidate) ||
      !inspectModelingGraph(candidate).safe
    )
      return null;
    const previous: OpenApiDocument = document.toJS();
    let next = candidate as OpenApiDocument;
    const paths: ModelingYamlPath[] = [];
    if (context.kind === 'model') {
      paths.push(previous['swagger'] ? ['definitions'] : ['components', 'schemas']);
    } else if ('key' in context && context.key) {
      const path = modelingEndpointSchemaPath(previous, context.kind, context.key);
      if (!path) return null;
      paths.push(path);
    }
    let changed = false;
    if (context.kind === 'model') {
      const root = previous['swagger'] ? ['definitions'] : ['components', 'schemas'];
      for (const name of safety.readOnlySchemaNames) {
        if (
          JSON.stringify(valueAt(previous, [...root, name])) !==
          JSON.stringify(valueAt(next, [...root, name]))
        ) {
          throw new Error(
            'Shared YAML nodes are read-only in Modeling. Edit the anchor and its aliases explicitly in Code Editor.',
          );
        }
      }
      const beforeSchemas = valueAt(previous, root) as Record<string, unknown> | undefined;
      const afterSchemas = valueAt(next, root) as Record<string, unknown> | undefined;
      const removed = Object.keys(beforeSchemas ?? {}).filter(
        (key) => !Object.hasOwn(afterSchemas ?? {}, key),
      );
      const added = Object.keys(afterSchemas ?? {}).filter(
        (key) => !Object.hasOwn(beforeSchemas ?? {}, key),
      );
      const rename = context.rename;
      if (
        rename &&
        (removed.length !== 1 ||
          added.length !== 1 ||
          removed[0] !== rename.from ||
          added[0] !== rename.to)
      ) {
        throw new Error('The rename does not match the current schema catalog.');
      }
      if (rename && beforeSchemas) {
        const { from: oldName, to: newName } = rename;
        const map = document.getIn(root, true);
        if (!isMap(map)) return null;
        const pair = map.items.find((item) => String(item.key) === oldName);
        if (!pair) return null;
        pair.key = document.createNode(newName);
        beforeSchemas[newName] = beforeSchemas[oldName];
        delete beforeSchemas[oldName];
        for (const path of modelingSchemaReferencePaths(previous, oldName)) {
          const ref = valueAt(previous, path);
          if (typeof ref !== 'string') continue;
          const updated = renameModelingSchemaRef(ref, oldName, newName);
          document.setIn(path, updated);
          setValueAt(previous, path, updated);
        }
        next = prepareModelingRenameProposal(next, oldName, newName);
        changed = true;
      }
    }
    const patchedBefore = previous;
    const patchedAfter = next;
    for (const path of paths) {
      changed = patch(path, valueAt(patchedBefore, path), valueAt(patchedAfter, path)) || changed;
    }
    if (changed || context.kind === 'parameter') {
      for (const key of Object.keys(next)) {
        if (key.startsWith('x-apiora-'))
          changed = patch([key], previous[key], next[key]) || changed;
      }
    }
    if (!changed) return null;
    const persisted = renderFormMutation(source, document);
    const exported = stripApioraStudioExtensionsFromYaml(persisted);
    const doc: OpenApiDocument = omitApioraStudioExtensions(document.toJS());
    return {
      doc,
      exportYaml: exported,
      persistedYaml: persisted,
      yamlDocument: ModelingYamlDocument.fromMutation(persisted, document),
    };

    function patch(path: ModelingYamlPath, before: unknown, after: unknown): boolean {
      // Compare native values; scalar style and untouched YAML nodes are retained.
      if (JSON.stringify(before) === JSON.stringify(after)) return false;
      if (after === undefined) {
        document.deleteIn(path);
        return true;
      }
      const node = document.getIn(path, true);
      if (
        safety.readOnlyPaths.some(
          (protectedPath) =>
            protectedPath.length <= path.length &&
            protectedPath.every((key, index) => path[index] === key),
        )
      ) {
        throw new Error('Shared YAML nodes require explicit Code Editor edits.');
      }
      if (isMap(node) && after && typeof after === 'object' && !Array.isArray(after)) {
        let mapChanged = false;
        const beforeRecord = before as Record<string, unknown>;
        const afterRecord = after as Record<string, unknown>;
        const removed = Object.keys(beforeRecord).filter((key) => !Object.hasOwn(afterRecord, key));
        const added = Object.keys(afterRecord).filter((key) => !Object.hasOwn(beforeRecord, key));
        const oldKey = removed[0];
        const newKey = added[0];
        const schemaCatalog =
          context.kind === 'model' &&
          paths.some(
            (owned) =>
              owned.length === path.length && owned.every((key, index) => key === path[index]),
          );
        if (
          !schemaCatalog &&
          removed.length === 1 &&
          added.length === 1 &&
          oldKey &&
          newKey &&
          JSON.stringify(beforeRecord[oldKey]) === JSON.stringify(afterRecord[newKey])
        ) {
          const pair = node.items.find((item) => String(item.key) === oldKey);
          if (pair) {
            pair.key = document.createNode(newKey);
            mapChanged = true;
            beforeRecord[newKey] = beforeRecord[oldKey];
            delete beforeRecord[oldKey];
          }
        }
        for (const key of new Set([...Object.keys(beforeRecord), ...Object.keys(afterRecord)])) {
          if (!(key in afterRecord)) {
            document.deleteIn([...path, key]);
            mapChanged = true;
          } else
            mapChanged = patch([...path, key], beforeRecord[key], afterRecord[key]) || mapChanged;
        }
        return mapChanged;
      } else if (isSeq(node) && Array.isArray(after) && node.items.length === after.length) {
        for (let index = 0; index < node.items.length; index += 1) {
          patch([...path, index], (before as unknown[])[index], (after as unknown[])[index]);
        }
      } else document.setIn(path, document.createNode(after));
      return true;
    }
  } catch {
    onRefused?.(
      'Cannot safely apply this edit. The contract is preserved. Use Code Editor to edit shared YAML nodes or correct the document.',
    );
    return null;
  }
}

function valueAt(value: unknown, path: ModelingYamlPath): unknown {
  for (const key of path) {
    if (!value || typeof value !== 'object') return undefined;
    value = (value as Record<string | number, unknown>)[key];
  }
  return value;
}

function setValueAt(value: unknown, path: ModelingYamlPath, updated: unknown): void {
  const key = path.at(-1);
  const parent = valueAt(value, path.slice(0, -1));
  if (parent && typeof parent === 'object' && key !== undefined)
    Object.defineProperty(parent, key, {
      value: updated,
      writable: true,
      enumerable: true,
      configurable: true,
    });
}
