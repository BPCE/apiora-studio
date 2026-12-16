import { ModelingYamlDocument } from './modeling-yaml-document';
import { omitApioraStudioExtensions } from './info';
import type { ModelingYamlEditResult } from './modeling-yaml-edit';
import { stripApioraStudioExtensionsFromYaml } from './info';
import { stripStudioSourceRanges } from './studio-yaml-source';
import type { OpenApiDocument } from './info';
import type { ModelingYamlPath } from './modeling-yaml-order';
import { isMap, isScalar, parseDocument } from 'yaml';

/** Preserve the export's YAML nodes while retaining existing private studio payloads. */
export function mergeModelingStudioYaml(exportYaml: string, persistedYaml: string): string {
  if (!persistedYaml.includes('x-apiora-')) return exportYaml;
  const persisted = parseDocument(persistedYaml, { keepSourceTokens: true });
  if (stripStudioSourceRanges(persistedYaml, persisted) === exportYaml) return persistedYaml;
  const document = parseDocument(exportYaml);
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

/** Insert a native schema once, retaining existing map nodes and relative order. */
export function prependModelingYaml(
  entry: { exportYaml: string; persistedYaml: string },
  path: ModelingYamlPath,
  name: string,
  snapshot?: ModelingYamlDocument,
): ModelingYamlEditResult | null {
  try {
    const source = mergeModelingStudioYaml(entry.exportYaml, entry.persistedYaml);
    const current = snapshot?.source === source ? snapshot : ModelingYamlDocument.parse(source);
    const document = current.fork();
    if (!name.trim()) return null;
    if (!document.hasIn(path)) document.setIn(path, {});
    const schemas = document.getIn(path, true);
    if (!isMap(schemas) || schemas.has(name)) return null;
    schemas.add({ key: document.createNode(name), value: document.createNode({ type: 'object' }) });
    const inserted = schemas.items.pop();
    if (!inserted) return null;
    schemas.items.unshift(inserted);
    const persistedYaml = document.toString({ lineWidth: 0, verifyAliasOrder: true });
    return {
      persistedYaml,
      yamlDocument: ModelingYamlDocument.fromMutation(persistedYaml, document),
      exportYaml: stripApioraStudioExtensionsFromYaml(persistedYaml),
      doc: omitApioraStudioExtensions(document.toJS()),
    };
  } catch {
    return null;
  }
}
