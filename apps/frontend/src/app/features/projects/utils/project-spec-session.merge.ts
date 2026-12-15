import {
  ensureOpenApiPathParametersFromTemplates,
  omitApioraStudioExtensions,
  prepareOpenApiDocumentForDump,
  stripApioraStudioExtensionsFromYaml,
  type OpenApiDocument,
} from '@apiora/studio-spec';
import { dump as dumpYaml } from 'js-yaml';

import {
  asRecord,
  countOpenApiPathOperations,
  HTTP_METHODS,
  isEmptyObject,
  normalizeInfoText,
  stableJson,
  tryParseOpenApiPreviewDocument,
} from './project-spec-session.parse';

/** Form merge hints: the step that owns a slice may clear it, including an empty mapping. */
export type FormExportMergeOptions = {
  pathsAuthority?: boolean;
  schemasAuthority?: boolean;
  schemesAuthority?: boolean;
};

/** True when next components are empty-ish (Info/Paths hydrate), not a Modeling/Security edit. */
function isStubbyComponentsOverlay(locked: unknown, next: unknown): boolean {
  if (stableJson(locked) === stableJson(next)) {
    return true;
  }
  const nextRec = asRecord(next);
  if (!nextRec) {
    return true;
  }

  for (const value of Object.values(nextRec)) {
    if (value == null) {
      continue;
    }
    if (isEmptyObject(value)) {
      continue;
    }
    if (typeof value === 'object') {
      return false;
    }
    if (value !== '' && value !== false) {
      return false;
    }
  }
  return true;
}

/**
 * Merge info: form owns description (omit/blank clears), contact/license nested merge,
 * form owns all info-level x-* keys (no keystroke accumulation).
 */
export function mergeInfoPreserveUnknown(
  locked: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> {
  const lockedWithoutExtensions = Object.fromEntries(
    Object.entries(locked).filter(([key]) => !/^x-/i.test(key)),
  );
  const nextExtensions = Object.fromEntries(
    Object.entries(next).filter(([key]) => /^x-/i.test(key)),
  );
  const merged: Record<string, unknown> = {
    ...lockedWithoutExtensions,
    ...Object.fromEntries(Object.entries(next).filter(([key]) => !/^x-/i.test(key))),
    ...nextExtensions,
  };

  if (!('description' in next) || String(next['description'] ?? '').trim() === '') {
    delete merged['description'];
  }

  for (const nested of ['contact', 'license'] as const) {
    const lockedNested = asRecord(locked[nested]);
    const nextNested = asRecord(next[nested]);
    if (nextNested && lockedNested) {
      merged[nested] = { ...lockedNested, ...nextNested };
    } else if (nextNested) {
      merged[nested] = nextNested;
    } else if (!(nested in next)) {
      delete merged[nested];
    }
  }

  return merged;
}

function isStubbyPathsOverlay(lockedPaths: unknown, nextPaths: unknown): boolean {
  const locked = asRecord(lockedPaths) ?? {};
  const next = asRecord(nextPaths) ?? {};

  for (const [path, nextItem] of Object.entries(next)) {
    const lockedItem = asRecord(locked[path]);
    const nextPathItem = asRecord(nextItem);
    if (!lockedItem || !nextPathItem) {
      return false;
    }
    for (const [method, nextOpValue] of Object.entries(nextPathItem)) {
      if (!HTTP_METHODS.has(method.toLowerCase())) {
        continue;
      }
      const lockedOp = asRecord(lockedItem[method]);
      const nextOp = asRecord(nextOpValue);
      if (!lockedOp || !nextOp) {
        return false;
      }
      if (!isStubbyFormOperation(nextOp)) {
        const lockedSummary = String(lockedOp['summary'] ?? '').trim();
        const nextSummary = String(nextOp['summary'] ?? '').trim();
        if (nextSummary && lockedSummary && nextSummary !== lockedSummary) {
          return false;
        }
        const lockedTags = JSON.stringify(lockedOp['tags'] ?? []);
        const nextTags = JSON.stringify(nextOp['tags'] ?? []);
        if (lockedTags !== nextTags) {
          return false;
        }
        if (responseStatusSet(lockedOp) !== responseStatusSet(nextOp)) {
          return false;
        }
        if (Boolean(lockedOp['deprecated']) !== Boolean(nextOp['deprecated'])) {
          return false;
        }
      }
    }
  }
  return Object.keys(next).length > 0;
}

function nextOperationsAreStubby(nextPaths: unknown): boolean {
  const next = asRecord(nextPaths) ?? {};
  let sawOperation = false;
  for (const nextItem of Object.values(next)) {
    const nextPathItem = asRecord(nextItem);
    if (!nextPathItem) {
      continue;
    }
    for (const [method, nextOpValue] of Object.entries(nextPathItem)) {
      if (!HTTP_METHODS.has(method.toLowerCase())) {
        continue;
      }
      const nextOp = asRecord(nextOpValue);
      if (!nextOp || !isStubbyFormOperation(nextOp)) {
        return false;
      }
      sawOperation = true;
    }
  }
  return sawOperation;
}

function pathSummariesMatch(lockedPaths: unknown, nextPaths: unknown): boolean {
  const locked = asRecord(lockedPaths) ?? {};
  const next = asRecord(nextPaths) ?? {};
  for (const [path, nextItem] of Object.entries(next)) {
    const lockedItem = asRecord(locked[path]);
    const nextPathItem = asRecord(nextItem);
    if (!lockedItem || !nextPathItem) {
      return false;
    }
    for (const [method, nextOpValue] of Object.entries(nextPathItem)) {
      if (!HTTP_METHODS.has(method.toLowerCase())) {
        continue;
      }
      const lockedOp = asRecord(lockedItem[method]);
      const nextOp = asRecord(nextOpValue);
      if (!lockedOp || !nextOp) {
        return false;
      }
      if (String(lockedOp['summary'] ?? '').trim() !== String(nextOp['summary'] ?? '').trim()) {
        return false;
      }
    }
  }
  return true;
}

export function replaceYamlRootMapping(
  yaml: string,
  key: string,
  value: unknown,
): string | null {
  const lines = yaml.split('\n');
  let start = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (new RegExp(`^${key}:(\\s|$)`).test(lines[index] ?? '')) {
      start = index;
      break;
    }
  }
  if (start < 0) {
    return null;
  }

  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (line.trim() === '' || line.trimStart().startsWith('#')) {
      continue;
    }
    if (/^[A-Za-z0-9_-]+:/.test(line)) {
      end = index;
      break;
    }
  }

  const dumped = dumpYaml({ [key]: value }, { lineWidth: -1, noRefs: true }).replace(/\n$/, '');
  return [...lines.slice(0, start), ...dumped.split('\n'), ...lines.slice(end)].join('\n');
}

export function patchOpenApiYamlInfoTitle(yaml: string, title: string): string | null {
  return patchOpenApiYamlInfoScalar(yaml, 'title', title);
}

export function patchOpenApiYamlInfoScalar(
  yaml: string,
  field: 'title' | 'version',
  value: string,
): string | null {
  const lines = yaml.split('\n');
  let inInfo = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (/^info:(\s|$)/.test(line)) {
      inInfo = true;
      continue;
    }
    if (inInfo && /^[A-Za-z0-9_-]+:/.test(line)) {
      break;
    }
    if (!inInfo) {
      continue;
    }
    const match = line.match(new RegExp(`^(\\s*${field}:\\s*)(.*)$`));
    if (!match) {
      continue;
    }
    const prefix = match[1] ?? '';
    const needsQuotes = /[:#{}[\],&*?|>!%@`]/.test(value) || value === '';
    const rendered = needsQuotes ? JSON.stringify(value) : value;
    lines[index] = `${prefix}${rendered}`;
    return lines.join('\n');
  }
  return null;
}

function mergeOperationRich(
  locked: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> {
  // Paths form rebuilds stub ops (summary + tags + 200 Success). Keep locked richness.
  if (isStubbyFormOperation(next)) {
    const summary = next['summary'];
    const nextTags = next['tags'];
    const result = { ...locked };
    let changed = false;

    if (summary !== undefined && String(summary) !== String(locked['summary'] ?? '')) {
      result['summary'] = summary;
      changed = true;
    }

    if (Array.isArray(nextTags)) {
      const lockedTagsJson = JSON.stringify(locked['tags'] ?? []);
      const nextTagsJson = JSON.stringify(nextTags);
      if (lockedTagsJson !== nextTagsJson) {
        if (nextTags.length === 0) {
          delete result['tags'];
        } else {
          result['tags'] = nextTags;
        }
        changed = true;
      }
    }

    return changed ? result : locked;
  }

  const merged: Record<string, unknown> = { ...locked, ...next };
  if (next['x-error-style'] != null && next['deprecated'] !== true) {
    delete merged['deprecated'];
  }
  for (const field of ['responses', 'parameters', 'requestBody', 'callbacks'] as const) {
    const lockedValue = locked[field];
    const nextValue = next[field];
    if (lockedValue == null) {
      continue;
    }
    if (nextValue == null || isEmptyObject(nextValue)) {
      merged[field] = lockedValue;
      continue;
    }
    if (field === 'responses') {
      const lockedResponses = asRecord(lockedValue) ?? {};
      const nextResponses = asRecord(nextValue) ?? {};
      const nextOwnsErrors = next['x-error-style'] != null;
      const responses: Record<string, unknown> = {};
      for (const [status, body] of Object.entries(lockedResponses)) {
        if (nextOwnsErrors && Number(status) >= 400 && !(status in nextResponses)) {
          continue;
        }
        responses[status] = body;
      }
      for (const [status, body] of Object.entries(nextResponses)) {
        const lockedBody = asRecord(lockedResponses[status]);
        const nextBody = asRecord(body);
        if (lockedBody && nextBody) {
          const nextHasContent = nextBody['content'] != null || nextBody['schema'] != null;
          responses[status] = nextHasContent ? { ...lockedBody, ...nextBody } : lockedBody;
        } else if (!lockedBody && nextBody && isStubbyResponseBody(nextBody)) {
          // Do not invent stubby 200 Success over a locked op that lacked that status.
          continue;
        } else {
          responses[status] = body;
        }
      }
      merged['responses'] = responses;
    }
  }

  // Endpoints form owns operation tags (same as deprecated): omitting tags clears them.
  const nextTags = next['tags'];
  if (next['x-error-style'] != null) {
    if (Array.isArray(nextTags) && nextTags.length > 0) {
      merged['tags'] = nextTags;
    } else {
      delete merged['tags'];
    }
  } else if (Array.isArray(nextTags)) {
    if (nextTags.length === 0) {
      delete merged['tags'];
    } else {
      merged['tags'] = nextTags;
    }
  }

  return merged;
}

function responseStatusSet(operation: Record<string, unknown>): string {
  const responses = asRecord(operation['responses']);
  if (!responses) {
    return '';
  }
  return Object.keys(responses).sort().join(',');
}

function isStubbyResponseBody(body: Record<string, unknown>): boolean {
  const keys = Object.keys(body);
  return keys.length === 1 && keys[0] === 'description' && String(body['description'] ?? '') === 'Success';
}

/** Operation shape produced by `buildOpenApiPathsFromRows` (form overlay, not a full OpenAPI op). */
function isStubbyFormOperation(op: Record<string, unknown>): boolean {
  const keys = Object.keys(op);
  const allowed = new Set(['summary', 'tags', 'responses', 'description']);
  if (keys.some((key) => !allowed.has(key))) {
    return false;
  }
  const tags = op['tags'];
  if (tags != null && !Array.isArray(tags)) {
    return false;
  }
  const responses = asRecord(op['responses']);
  if (!responses) {
    return keys.every((key) => key === 'summary' || key === 'tags' || key === 'description');
  }
  const statuses = Object.keys(responses);
  if (statuses.length !== 1 || statuses[0] !== '200') {
    return false;
  }
  const body = asRecord(responses['200']);
  return !!body && isStubbyResponseBody(body);
}

/**
 * Merge paths: next is the authority for which path/methods exist (Paths form).
 * For overlapping ops, keep locked richness when next responses are stubby.
 */
export function mergePathsRich(lockedPaths: unknown, nextPaths: unknown): Record<string, unknown> {
  const locked = asRecord(lockedPaths) ?? {};
  const next = asRecord(nextPaths) ?? {};
  const result: Record<string, unknown> = {};

  for (const [path, nextItem] of Object.entries(next)) {
    const lockedItem = asRecord(locked[path]) ?? {};
    const nextPathItem = asRecord(nextItem);
    if (!nextPathItem) {
      result[path] = nextItem;
      continue;
    }

    const mergedItem: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(lockedItem)) {
      if (!HTTP_METHODS.has(key.toLowerCase())) {
        mergedItem[key] = value;
      }
    }
    for (const [key, value] of Object.entries(nextPathItem)) {
      if (!HTTP_METHODS.has(key.toLowerCase())) {
        mergedItem[key] = value;
        continue;
      }
      const lockedOp = asRecord(lockedItem[key]);
      const nextOp = asRecord(value);
      if (lockedOp && nextOp) {
        mergedItem[key] = mergeOperationRich(lockedOp, nextOp);
      } else {
        mergedItem[key] = value;
      }
    }
    result[path] = mergedItem;
  }

  return result;
}

function isEmptyMapping(value: unknown): boolean {
  const record = asRecord(value);
  return !record || Object.keys(record).length === 0;
}

function isSwagger2Document(doc: Record<string, unknown>): boolean {
  return String(doc['swagger'] ?? '').length > 0;
}

function readNativeSchemaCatalog(doc: Record<string, unknown>): unknown {
  if (isSwagger2Document(doc)) {
    return doc['definitions'] ?? {};
  }
  return asRecord(doc['components'])?.['schemas'] ?? {};
}

function readNativeSchemeCatalog(doc: Record<string, unknown>): unknown {
  if (isSwagger2Document(doc)) {
    return doc['securityDefinitions'] ?? {};
  }
  return asRecord(doc['components'])?.['securitySchemes'] ?? {};
}

function ownerSchemaCatalogChanged(
  locked: Record<string, unknown>,
  next: Record<string, unknown>,
  options?: FormExportMergeOptions,
): boolean {
  return (
    !!options?.schemasAuthority &&
    stableJson(readNativeSchemaCatalog(locked)) !== stableJson(readNativeSchemaCatalog(next))
  );
}

function ownerSchemeCatalogChanged(
  locked: Record<string, unknown>,
  next: Record<string, unknown>,
  options?: FormExportMergeOptions,
): boolean {
  return (
    !!options?.schemesAuthority &&
    stableJson(readNativeSchemeCatalog(locked)) !== stableJson(readNativeSchemeCatalog(next))
  );
}

/** Swagger 2 stores models/schemes at the root, not under `components`. */
function applySwagger2OwnerCatalogs(
  merged: Record<string, unknown>,
  locked: Record<string, unknown>,
  next: Record<string, unknown>,
  options?: FormExportMergeOptions,
): void {
  if (!isSwagger2Document(locked) && !isSwagger2Document(next)) {
    return;
  }
  if (!asRecord(locked['components']) && !asRecord(next['components'])) {
    delete merged['components'];
  }
  if (options?.schemasAuthority) {
    const nextDefs = asRecord(next['definitions']);
    if (isEmptyMapping(nextDefs)) {
      delete merged['definitions'];
    } else {
      merged['definitions'] = nextDefs;
    }
  }
  if (options?.schemesAuthority) {
    const nextSchemes = asRecord(next['securityDefinitions']);
    if (isEmptyMapping(nextSchemes)) {
      delete merged['securityDefinitions'];
    } else {
      merged['securityDefinitions'] = mergeSecuritySchemesRich(
        locked['securityDefinitions'],
        nextSchemes,
      );
    }
  }
}

export function mergeComponentsRich(
  locked: unknown,
  next: unknown,
  options?: FormExportMergeOptions,
): unknown {
  const lockedRec = asRecord(locked);
  const nextRec = asRecord(next);
  if (!nextRec) {
    if (options?.schemasAuthority || options?.schemesAuthority) {
      return next ?? {};
    }
    return locked;
  }
  if (!lockedRec) {
    return next;
  }
  const result: Record<string, unknown> = { ...lockedRec };
  for (const [key, value] of Object.entries(nextRec)) {
    if (key === 'schemas') {
      const nextSchemas = asRecord(value);
      const lockedSchemas = asRecord(lockedRec['schemas']);
      if (isEmptyMapping(nextSchemas)) {
        if (options?.schemasAuthority) {
          if (nextSchemas) {
            result['schemas'] = nextSchemas;
          } else {
            delete result['schemas'];
          }
        } else if (lockedSchemas) {
          result['schemas'] = lockedSchemas;
        }
        continue;
      }
      // Form catalog wins: spreading locked keys resurrects renamed/deleted models.
      result['schemas'] = { ...nextSchemas };
      continue;
    }
    if (key === 'securitySchemes') {
      const nextSchemes = asRecord(value);
      if (isEmptyMapping(nextSchemes)) {
        if (options?.schemesAuthority) {
          delete result['securitySchemes'];
        }
        continue;
      }
      result['securitySchemes'] = mergeSecuritySchemesRich(lockedRec['securitySchemes'], value);
      continue;
    }
    result[key] = value;
  }
  if (options?.schemasAuthority && !('schemas' in nextRec)) {
    delete result['schemas'];
  }
  if (options?.schemesAuthority && !('securitySchemes' in nextRec)) {
    delete result['securitySchemes'];
  }
  return result;
}

// Only discard fields owned by the authentication method being replaced.
function previousSchemeFields(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
): string[] {
  if (!next['type']) return [];
  if (previous['type'] === next['type']) {
    return previous['type'] === 'http' &&
      previous['scheme'] === 'bearer' &&
      next['scheme'] &&
      next['scheme'] !== 'bearer'
      ? ['bearerFormat']
      : [];
  }

  switch (previous['type']) {
    case 'http':
      return ['scheme', 'bearerFormat'];
    case 'apiKey':
      return ['in', 'name'];
    case 'openIdConnect':
      return ['openIdConnectUrl'];
    case 'oauth2':
      return 'flows' in previous ? ['flows'] : ['flow', 'authorizationUrl', 'tokenUrl', 'scopes'];
    default:
      return [];
  }
}

/**
 * Form rebuilds often lose oauth scope descriptions (`write:pets: write:pets`).
 * Keep locked descriptions when the form only has tautological scope text.
 */
export function mergeSecuritySchemesRich(locked: unknown, next: unknown): unknown {
  const lockedRec = asRecord(locked) ?? {};
  const nextRec = asRecord(next);
  if (!nextRec) {
    return locked;
  }

  const result: Record<string, unknown> = {};
  for (const [name, nextScheme] of Object.entries(nextRec)) {
    const lockedScheme = asRecord(lockedRec[name]);
    const nextSchemeRec = asRecord(nextScheme);
    if (!nextSchemeRec) {
      result[name] = nextScheme;
      continue;
    }
    if (!lockedScheme) {
      result[name] = nextScheme;
      continue;
    }

    const mergedScheme: Record<string, unknown> = { ...lockedScheme, ...nextSchemeRec };
    for (const field of previousSchemeFields(lockedScheme, nextSchemeRec)) {
      if (!Object.hasOwn(nextSchemeRec, field)) delete mergedScheme[field];
    }
    const lockedFlows = asRecord(lockedScheme['flows']);
    const nextFlows = asRecord(nextSchemeRec['flows']);
    if (lockedFlows && nextFlows) {
      const flows: Record<string, unknown> = { ...lockedFlows };
      for (const [flowName, nextFlow] of Object.entries(nextFlows)) {
        const lockedFlow = asRecord(lockedFlows[flowName]);
        const nextFlowRec = asRecord(nextFlow);
        if (!nextFlowRec) {
          flows[flowName] = nextFlow;
          continue;
        }
        if (!lockedFlow) {
          flows[flowName] = nextFlow;
          continue;
        }
        const lockedScopes = asRecord(lockedFlow['scopes']) ?? {};
        const nextScopes = asRecord(nextFlowRec['scopes']) ?? {};
        const scopes: Record<string, unknown> = {};
        for (const [scope, nextDesc] of Object.entries(nextScopes)) {
          const lockedDesc = lockedScopes[scope];
          const nextText = String(nextDesc ?? '');
          if (lockedDesc != null && (nextText === scope || nextText === '')) {
            scopes[scope] = lockedDesc;
          } else {
            scopes[scope] = nextDesc;
          }
        }
        flows[flowName] = { ...lockedFlow, ...nextFlowRec, scopes };
      }
      mergedScheme['flows'] = flows;
    }
    result[name] = mergedScheme;
  }
  return result;
}

/**
 * Apply form-built OpenAPI export onto a locked import document.
 */
export function mergeFormExportIntoLockedDocument(
  lockedYaml: string,
  nextExportYaml: string,
  options?: FormExportMergeOptions,
): string {
  const lockedDoc = tryParseOpenApiPreviewDocument(lockedYaml);
  const nextDoc = tryParseOpenApiPreviewDocument(nextExportYaml);
  if (!lockedDoc) {
    return nextExportYaml.trim() ? stripApioraStudioExtensionsFromYaml(nextExportYaml) : lockedYaml;
  }
  if (!nextDoc) {
    return lockedYaml;
  }

  const previousOps = countOpenApiPathOperations(lockedYaml);
  const nextOps = countOpenApiPathOperations(nextExportYaml);
  const lockedRec = asRecord(lockedDoc) ?? {};
  const nextRec = asRecord(nextDoc) ?? {};
  const pathsUnchanged =
    previousOps === nextOps && stableJson(lockedDoc.paths) === stableJson(nextDoc.paths);
  const componentsUnchanged =
    stableJson(lockedDoc.components) === stableJson(nextDoc.components);
  const ownerSliceChanged =
    ownerSchemaCatalogChanged(lockedRec, nextRec, options) ||
    ownerSchemeCatalogChanged(lockedRec, nextRec, options);

  const lockedInfo = asRecord(lockedDoc.info) ?? {};
  const nextInfo = asRecord(nextDoc.info) ?? {};
  const lockedTitle = String(lockedInfo['title'] ?? '').trim();
  const nextTitle = String(nextInfo['title'] ?? '').trim();
  const lockedVersion = String(lockedInfo['version'] ?? '').trim();
  const nextVersion = String(nextInfo['version'] ?? '').trim();
  const descriptionsEquivalent =
    normalizeInfoText(lockedInfo['description']) === normalizeInfoText(nextInfo['description']);
  const { title: _lt, version: _lv, description: _ld, ...lockedInfoRest } = lockedInfo;
  const { title: _nt, version: _nv, description: _nd, ...nextInfoRest } = nextInfo;
  const infoRestUnchanged =
    descriptionsEquivalent && stableJson(lockedInfoRest) === stableJson(nextInfoRest);
  const nextServersMissing = nextDoc.servers == null;
  const serversUnchanged =
    nextServersMissing || stableJson(lockedDoc.servers) === stableJson(nextDoc.servers);
  const documentTagsChanged =
    JSON.stringify(lockedDoc.tags ?? []) !== JSON.stringify(nextDoc.tags ?? []) &&
    !nextOperationsAreStubby(nextDoc.paths);

  if (
    pathsUnchanged &&
    componentsUnchanged &&
    infoRestUnchanged &&
    serversUnchanged &&
    !ownerSliceChanged &&
    !documentTagsChanged
  ) {
    if (lockedTitle === nextTitle && lockedVersion === nextVersion) {
      return lockedYaml;
    }
    let patched = lockedYaml;
    if (lockedTitle !== nextTitle) {
      patched = patchOpenApiYamlInfoTitle(patched, nextTitle) ?? '';
    }
    if (patched && lockedVersion !== nextVersion) {
      patched = patchOpenApiYamlInfoScalar(patched, 'version', nextVersion) ?? '';
    }
    if (patched) {
      return patched;
    }
  }

  if (
    lockedTitle !== nextTitle &&
    lockedVersion === nextVersion &&
    descriptionsEquivalent &&
    previousOps === nextOps &&
    previousOps > 0
  ) {
    const patched = patchOpenApiYamlInfoTitle(lockedYaml, nextTitle);
    if (patched) {
      return patched;
    }
  }

  /**
   * Info (and similar) form rebuilds often emit `paths: {}` while a locked import still has
   * operations. Never wipe locked path richness for that overlay; patch info/servers only.
   * The Paths form passes `pathsAuthority` so an empty `paths: {}` is an intentional clear.
   */
  if (
    !options?.pathsAuthority &&
    previousOps > 0 &&
    nextOps === 0 &&
    isEmptyObject(nextDoc.paths)
  ) {
    const mergedInfo = mergeInfoPreserveUnknown(lockedInfo, nextInfo);
    let updated = replaceYamlRootMapping(lockedYaml, 'info', mergedInfo);
    if (updated && !serversUnchanged && !nextServersMissing) {
      const withServers = replaceYamlRootMapping(updated, 'servers', nextDoc.servers);
      if (withServers) {
        updated = withServers;
      }
    }
    if (updated) {
      return stripApioraStudioExtensionsFromYaml(updated);
    }
  }

  const skipInfoOnlyOverlay = ownerSliceChanged;

  /**
   * Info-only overlay must not run when components/schemas actually changed (Modeling).
   * Empty stubby components from Paths/Info hydrate still count as overlay-safe.
   * Owner-step clears (empty schemas / omitted schemes) skip this overlay.
   */
  const infoOnlyOverlay =
    !skipInfoOnlyOverlay &&
    !documentTagsChanged &&
    previousOps === nextOps &&
    previousOps > 0 &&
    (componentsUnchanged ||
      isStubbyComponentsOverlay(lockedDoc.components, nextDoc.components)) &&
    (pathsUnchanged || isStubbyPathsOverlay(lockedDoc.paths, nextDoc.paths));
  if (infoOnlyOverlay) {
    const infoOrServersChanged =
      !infoRestUnchanged ||
      lockedTitle !== nextTitle ||
      lockedVersion !== nextVersion ||
      !descriptionsEquivalent ||
      !serversUnchanged;
    if (infoOrServersChanged) {
      const mergedInfo = mergeInfoPreserveUnknown(lockedInfo, nextInfo);
      let updated = replaceYamlRootMapping(lockedYaml, 'info', mergedInfo);
      if (updated && !serversUnchanged && !nextServersMissing) {
        const withServers = replaceYamlRootMapping(updated, 'servers', nextDoc.servers);
        if (withServers) {
          updated = withServers;
        }
      }
      if (updated) {
        return stripApioraStudioExtensionsFromYaml(updated);
      }
    } else if (pathsUnchanged || isStubbyPathsOverlay(lockedDoc.paths, nextDoc.paths)) {
      // Paths form hydrate / no-op stubby rebuild: keep locked bytes (no dump reformat).
      if (pathSummariesMatch(lockedDoc.paths, nextDoc.paths)) {
        return lockedYaml;
      }
    }
  }

  const merged: Record<string, unknown> = {
    ...lockedRec,
    info: mergeInfoPreserveUnknown(lockedInfo, nextInfo),
    servers: nextServersMissing ? lockedDoc.servers : nextDoc.servers,
    paths: ensureOpenApiPathParametersFromTemplates(
      mergePathsRich(lockedDoc.paths, nextDoc.paths),
    ),
  };
  if (asRecord(lockedDoc.components) || asRecord(nextDoc.components)) {
    merged['components'] = mergeComponentsRich(
      lockedDoc.components,
      nextDoc.components,
      options,
    );
  }
  if (nextDoc.tags !== undefined) {
    merged['tags'] = nextDoc.tags;
  } else if (options?.pathsAuthority) {
    delete merged['tags'];
  }
  if (nextDoc['security'] !== undefined) {
    merged['security'] = nextDoc['security'];
  } else if (options?.schemesAuthority) {
    delete merged['security'];
  }
  applySwagger2OwnerCatalogs(merged, lockedRec, nextRec, options);

  return dumpYaml(
    prepareOpenApiDocumentForDump(omitApioraStudioExtensions(merged as OpenApiDocument)),
    {
      lineWidth: -1,
      noRefs: true,
    },
  );
}
