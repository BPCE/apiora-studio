import { inspectModelingYaml } from '../../utils/modeling-yaml-safety';
import type { WritableSignal } from '@angular/core';

import type {
  ModelingField,
  ModelingModel,
  ModelingEndpointSchemaDoc,
  ModelingParametersDoc,
  OpenApiDocument,
} from '@apiora/studio-spec';
import { stripApioraStudioExtensionsFromYaml } from '@apiora/studio-spec';

import { isMap, isScalar, parseDocument } from 'yaml';

import type { ModelingFieldsReorder } from '../../components/modeling-fields-tree/modeling-fields-tree.reorder';
import { resolveModelingFieldOrder } from '../../components/modeling-fields-tree/modeling-fields-tree.reorder';
import type { ModelingReorder } from '../../components/modeling-reorder/modeling-reorder.directive';
import type { ProjectSpecSessionService } from '../../services/project-spec-session.service';
import {
  reorderModelingDocument,
  reorderModelingYaml,
  type ModelingYamlPath,
} from '../../utils/modeling-yaml-order';

export interface ModelingOrderHost {
  models: WritableSignal<ModelingModel[]>;
  modelingParameters: WritableSignal<ModelingParametersDoc>;
  selectedModelId: WritableSignal<string | null>;
  selectedFieldId: WritableSignal<string | null>;
  specSession: ProjectSpecSessionService;
  projectId: string;
  orderCommitted: (doc: OpenApiDocument, path: ModelingYamlPath) => void;
  orderRejected: () => void;
}

/** Insert one schema in the native YAML map without rebuilding existing models. */
export function prependModelingModel(host: ModelingOrderHost, model: ModelingModel): boolean {
  const entry = host.specSession.get(host.projectId);
  if (!entry) return false;
  const path = entry.doc['swagger'] ? ['definitions'] : ['components', 'schemas'];
  let persistedYaml: string;
  let exportYaml: string;
  let doc: OpenApiDocument;
  try {
    const source = mergeModelingStudioYaml(entry.exportYaml, entry.persistedYaml);
    if (!inspectModelingYaml(source).safe) return false;
    const document = parseDocument(source);
    if (document.errors.length) return false;
    if (!document.hasIn(path)) document.setIn(path, {});
    const schemas = document.getIn(path, true);
    if (!isMap(schemas) || schemas.has(model.name)) return false;
    schemas.add({ key: model.name, value: document.createNode({ type: 'object' }) });
    const inserted = schemas.items.pop();
    if (!inserted) return false;
    schemas.items.unshift(inserted);
    persistedYaml = document.toString({ lineWidth: 0, verifyAliasOrder: true });
    exportYaml = stripApioraStudioExtensionsFromYaml(persistedYaml);
    doc = parseDocument(exportYaml).toJS();
  } catch {
    return false;
  }
  host.specSession.set(host.projectId, {
    ...entry,
    doc,
    exportYaml,
    persistedYaml,
    exportLocked: true,
    origin: 'form',
  });
  host.models.update((models) => [model, ...models]);
  host.orderCommitted(doc, path);
  return true;
}

export function reorderModelingCollection(
  host: ModelingOrderHost,
  path: ModelingYamlPath,
  move: { from: string | number; to: string | number },
): boolean {
  return commitOrder(host, path, move.from, move.to);
}

export function reorderModelingModels(host: ModelingOrderHost, move: ModelingReorder): void {
  const models = host.models();
  const source = models.find((model) => model.id === move.from);
  const target = models.find((model) => model.id === move.to);
  if (!source || !target) return;
  const doc = host.specSession.get(host.projectId)?.doc;
  const path = doc?.['swagger'] ? ['definitions'] : ['components', 'schemas'];
  if (commitOrder(host, path, source.name, target.name)) {
    const next = [...models];
    next.splice(models.indexOf(target), 0, ...next.splice(models.indexOf(source), 1));
    host.models.set(next);
  }
}

export function reorderModelingFields(host: ModelingOrderHost, event: ModelingFieldsReorder): void {
  const model = host.models().find((item) => item.id === host.selectedModelId());
  if (!model) return;
  const move = resolveModelingFieldOrder(model.fields, model.type, event);
  if (!move) return;
  const doc = host.specSession.get(host.projectId)?.doc;
  const root = doc?.['swagger']
    ? ['definitions', model.name]
    : ['components', 'schemas', model.name];
  if (commitOrder(host, [...root, ...move.path], move.from, move.to)) {
    host.models.update((models) =>
      models.map((item) => (item.id === model.id ? { ...item, fields: move.fields } : item)),
    );
    // Selection uses index paths; reset it rather than selecting a different field after a move.
    host.selectedFieldId.set(null);
  }
}

export function reorderModelingParameters(host: ModelingOrderHost, move: ModelingReorder): void {
  const parameters = host.modelingParameters().parameters;
  const from = parameters.findIndex((parameter) => parameter.id === move.from);
  const to = parameters.findIndex((parameter) => parameter.id === move.to);
  if (from < 0 || to < 0 || from === to) return;
  if (commitOrder(host, ['x-apiora-modeling-parameters', 'parameters'], from, to, true)) {
    const next = [...parameters];
    next.splice(to, 0, ...next.splice(from, 1));
    host.modelingParameters.update((doc) => ({ ...doc, parameters: next }));
  }
}

/** A drop commits one session revision and queues the existing save path once. */
function commitOrder(
  host: ModelingOrderHost,
  path: ModelingYamlPath,
  from: string | number,
  to: string | number,
  studio = false,
  studioUpdates: { path: ModelingYamlPath; value: unknown }[] = [],
): boolean {
  if (from === to) return false;
  const entry = host.specSession.get(host.projectId);
  if (!entry) return false;
  let source: string;
  try {
    source = mergeModelingStudioYaml(entry.exportYaml, entry.persistedYaml);
  } catch {
    host.orderRejected();
    return false;
  }
  const result = reorderModelingYaml(source, path, from, to, studioUpdates);
  if (!result) {
    host.orderRejected();
    return false;
  }
  const persistedYaml = result.yaml;
  const exportYaml = stripApioraStudioExtensionsFromYaml(persistedYaml);
  const doc = studio
    ? entry.doc
    : (reorderModelingDocument(entry.doc, path, from, to) as OpenApiDocument);
  host.specSession.set(host.projectId, {
    ...entry,
    doc,
    exportYaml,
    persistedYaml,
    exportLocked: true,
    origin: 'form',
  });
  host.orderCommitted(doc, path);
  return true;
}

/** Preserve the export's YAML nodes while retaining existing private studio payloads. */
export function mergeModelingStudioYaml(exportYaml: string, persistedYaml: string): string {
  if (stripApioraStudioExtensionsFromYaml(persistedYaml) === exportYaml) return persistedYaml;
  if (!persistedYaml.includes('x-apiora-')) return exportYaml;
  const document = parseDocument(exportYaml);
  const persisted = parseDocument(persistedYaml);
  if (
    document.errors.length ||
    persisted.errors.length ||
    !isMap(document.contents) ||
    !isMap(persisted.contents)
  ) {
    throw new Error('Cannot preserve studio metadata in invalid YAML');
  }
  for (const pair of persisted.contents.items) {
    if (
      isScalar(pair.key) &&
      typeof pair.key.value === 'string' &&
      pair.key.value.startsWith('x-apiora-')
    ) {
      document.contents.items.push(pair);
    }
  }
  return document.toString({ lineWidth: 0, verifyAliasOrder: true });
}

/** Locate the inline schema displayed by the request/response editor. References stay read-only. */
export function modelingEndpointSchemaPath(
  document: OpenApiDocument,
  kind: 'requestBody' | 'response',
  key: string,
): ModelingYamlPath | null {
  const split = key.indexOf(':');
  if (split < 0) return null;
  const method = key.slice(0, split).toLowerCase();
  const path = key.slice(split + 1);
  const operationPath: ModelingYamlPath = ['paths', path, method];
  const operation = asRecord(asRecord(document.paths[path])[method]);
  if (kind === 'requestBody') {
    if (document['swagger']) {
      const parameters = operation['parameters'];
      if (!Array.isArray(parameters)) return null;
      const index = parameters.findIndex((parameter) => asRecord(parameter)['in'] === 'body');
      return index < 0 ? null : [...operationPath, 'parameters', index, 'schema'];
    }
    const media = modelingMediaType(asRecord(operation['requestBody'])['content']);
    return media ? [...operationPath, 'requestBody', 'content', media, 'schema'] : null;
  }
  const responses = asRecord(operation['responses']);
  const codes = [
    ...new Set([
      '200',
      '201',
      '202',
      ...Object.keys(responses)
        .sort()
        .filter((code) => /^2\d\d$/.test(code)),
    ]),
  ];
  for (const code of codes) {
    const response = asRecord(responses[code]);
    if (document['swagger'] && response['schema'])
      return [...operationPath, 'responses', code, 'schema'];
    const media = modelingMediaType(response['content']);
    if (media) return [...operationPath, 'responses', code, 'content', media, 'schema'];
  }
  return null;
}

function modelingMediaType(content: unknown): string | null {
  const media = asRecord(content);
  const types = [
    ...new Set([
      'application/json',
      'application/vnd.api+json',
      ...Object.keys(media).filter((type) => type.toLowerCase().includes('json')),
      ...Object.keys(media),
    ]),
  ];
  return types.find((type) => asRecord(media[type])['schema']) ?? null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function reorderModelingEndpointFields(
  host: ModelingOrderHost,
  schema: ModelingEndpointSchemaDoc | null,
  kind: string,
  key: string | null,
  event: ModelingFieldsReorder,
): ModelingField[] | null {
  const doc = host.specSession.get(host.projectId)?.doc;
  if (
    !doc ||
    !schema ||
    schema.sourceMode === 'ref' ||
    !key ||
    (kind !== 'requestBody' && kind !== 'response')
  )
    return null;
  const root = modelingEndpointSchemaPath(doc, kind, key);
  const move = resolveModelingFieldOrder(schema.fields, schema.type, event);
  if (!root || !move) return null;
  const extension =
    kind === 'requestBody' ? 'x-apiora-modeling-request-bodies' : 'x-apiora-modeling-responses';
  const committed = commitOrder(host, [...root, ...move.path], move.from, move.to, false, [
    { path: [extension, 'schemas', key, 'fields'], value: move.fields },
  ]);
  return committed ? move.fields : null;
}

export function reorderModelingComponent(
  host: ModelingOrderHost,
  event: { category: string; move: ModelingReorder },
): void {
  if (!['requestBodies', 'responses', 'parameters', 'examples'].includes(event.category)) return;
  const doc = host.specSession.get(host.projectId)?.doc;
  const path = doc?.['swagger'] ? [event.category] : ['components', event.category];
  reorderModelingCollection(host, path, event.move);
}

export function reorderModelingRoute(host: ModelingOrderHost, move: ModelingReorder): void {
  const split = (key: string) => {
    const index = key.indexOf(':');
    return { method: key.slice(0, index).toLowerCase(), path: key.slice(index + 1) };
  };
  const from = split(move.from);
  const to = split(move.to);
  const samePath = from.path === to.path;
  reorderModelingCollection(host, samePath ? ['paths', from.path] : ['paths'], {
    from: samePath ? from.method : from.path,
    to: samePath ? to.method : to.path,
  });
}

/** Retain the already-adapted Swagger projection while adopting native map order. */
export function modelingMapInDocumentOrder(
  native: unknown,
  projection: Record<string, unknown>,
): Record<string, unknown> {
  const keys = [...new Set([...Object.keys(asRecord(native)), ...Object.keys(projection)])];
  return Object.fromEntries(keys.map((key) => [key, projection[key] ?? asRecord(native)[key]]));
}

export function modelingOrderProjection(
  doc: OpenApiDocument,
  path: ModelingYamlPath,
  paths: Record<string, unknown>,
  components: Record<string, unknown>,
): { paths: Record<string, unknown>; components: Record<string, unknown> } {
  let nextPaths = paths;
  let nextComponents = components;
  if (path[0] === 'paths') {
    nextPaths = modelingMapInDocumentOrder(doc.paths, paths);
    if (typeof path[1] === 'string') {
      nextPaths[path[1]] = modelingMapInDocumentOrder(doc.paths[path[1]], asRecord(paths[path[1]]));
    }
  }
  if (path[0] === 'components') nextComponents = doc.components ?? {};
  if (doc['swagger'] && ['definitions', 'parameters', 'responses'].includes(String(path[0]))) {
    const key = path[0] === 'definitions' ? 'schemas' : String(path[0]);
    nextComponents = {
      ...components,
      [key]: modelingMapInDocumentOrder(doc[String(path[0])], asRecord(components[key])),
    };
  }
  return { paths: nextPaths, components: nextComponents };
}
