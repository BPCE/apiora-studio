import {
  buildGlobalSecurityArray,
  buildSecuritySchemesComponent,
  inspectModelingYaml,
  type OpenApiSecurityForm,
} from '@apiora/studio-spec';
import { isMap, isScalar, parseDocument } from 'yaml';

import { mergeSecuritySchemesRich } from './project-spec-session.merge';
import { asRecord, stableJson } from './project-spec-session.parse';

/** Only the Security controls edited in this transaction own YAML nodes. */
export function patchSecurityYaml(
  source: string,
  before: OpenApiSecurityForm,
  after: OpenApiSecurityForm,
): string {
  const document = parseDocument(source);
  const safety = inspectModelingYaml(source, document);
  if (!safety.safe) throw new Error('Unsafe YAML');

  function ensureWritable(path: string[]): void {
    if (
      safety.readOnlyPaths.some((shared) =>
        shared.slice(0, path.length).every((key, index) => key === path[index]),
      )
    )
      throw new Error('Shared security node');
  }

  function update(path: string[], value: unknown): void {
    ensureWritable(path);
    if (value === undefined) document.deleteIn(path);
    else document.setIn(path, document.createNode(value));
  }

  if (before.globalRequirements !== after.globalRequirements) {
    const requirements = buildGlobalSecurityArray(after.globalRequirements);
    if (
      stableJson(requirements) !== stableJson(buildGlobalSecurityArray(before.globalRequirements))
    ) {
      update(['security'], requirements.length ? requirements : undefined);
    }
  }

  const keys = new Set([
    ...Object.keys(before.endpointOverrides),
    ...Object.keys(after.endpointOverrides),
  ]);
  for (const key of keys) {
    const previous = before.endpointOverrides[key];
    const current = after.endpointOverrides[key];
    if (previous === current || stableJson(previous) === stableJson(current)) continue;
    const separator = key.indexOf(' ');
    const path = ['paths', key.slice(separator + 1), key.slice(0, separator).toLowerCase()];
    if (!document.hasIn(path)) throw new Error('Unknown operation');
    update([...path, 'security'], current && buildGlobalSecurityArray(current));
  }

  if (before.schemes !== after.schemes) {
    const swagger = document.has('swagger');
    const path = swagger ? ['securityDefinitions'] : ['components', 'securitySchemes'];
    if (before.schemes.length > after.schemes.length) {
      for (const scheme of before.schemes) {
        if (!after.schemes.includes(scheme)) update([...path, scheme.name.trim()], undefined);
      }
    }

    for (const [index, scheme] of after.schemes.entries()) {
      if (before.schemes.includes(scheme)) continue;
      const name = scheme.name.trim();
      const oldName = before.schemes[index]?.name.trim();
      const schemePath = [...path, name];
      if (!name || (name !== oldName && document.hasIn(schemePath))) {
        throw new Error('Empty or duplicate scheme name');
      }
      if (oldName && oldName !== name) {
        ensureWritable([...path, oldName]);
        const schemes = document.getIn(path, true);
        const pair =
          isMap(schemes) &&
          schemes.items.find((item) => isScalar(item.key) && item.key.value === oldName);
        if (!pair || !isScalar(pair.key)) throw new Error('Unknown scheme');
        pair.key.value = name;
        continue;
      }

      const projected = buildSecuritySchemesComponent([scheme], swagger ? 'swagger2' : 'openapi');
      if (!Object.hasOwn(projected, name)) throw new Error('Unsupported scheme');
      const original = document.getIn(schemePath, true);
      if (!isMap(original)) {
        update(schemePath, projected[name]);
        continue;
      }

      ensureWritable(schemePath);
      const locked: Record<string, unknown> = original.toJSON();
      const merged = asRecord(mergeSecuritySchemesRich({ [name]: locked }, projected));
      const fields = asRecord(merged?.[name]);
      if (!fields) throw new Error('Invalid scheme');
      for (const field of new Set([...Object.keys(locked), ...Object.keys(fields)])) {
        if (stableJson(locked[field]) !== stableJson(fields[field])) {
          update([...schemePath, field], fields[field]);
        }
      }
    }
  }
  return document.toString({ lineWidth: 0, verifyAliasOrder: true });
}
