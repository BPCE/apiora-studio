import {
  omitApioraStudioExtensions,
  stripApioraStudioExtensionsFromYaml,
  type OpenApiDocument,
} from '@apiora/studio-spec';
import { dump as dumpYaml, load as loadYaml } from 'js-yaml';

import type {
  ProjectSpecOrigin,
  ProjectSpecSessionEntry,
  ProjectSpecSessionService,
} from '../services/project-spec-session.service';

export const EMPTY_OPENAPI_YAML = `openapi: 3.0.0
info:
  title: ""
  version: ""
paths: {}
components:
  schemas: {}
`;

export function createEmptyOpenApiPreviewDocument(): OpenApiDocument {
  return {
    openapi: '3.0.0',
    info: { title: '', version: '' },
    paths: {},
    components: { schemas: {} },
  };
}

export function isBlankOpenApiYaml(yaml: string | null | undefined): boolean {
  return !String(yaml ?? '').trim();
}

export function tryParseOpenApiPreviewDocument(yaml: string): OpenApiDocument | null {
  if (isBlankOpenApiYaml(yaml)) {
    return null;
  }
  try {
    const parsed: unknown = loadYaml(yaml);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as OpenApiDocument;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function stableJson(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  const record = asRecord(value);
  if (!record) {
    return value;
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = sortKeysDeep(record[key]);
  }
  return sorted;
}

function normalizeInfoText(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

const HTTP_METHODS = new Set([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
]);

function countOpenApiPathOperations(yaml: string): number {
  const doc = tryParseOpenApiPreviewDocument(yaml);
  const paths = asRecord(doc?.paths);
  if (!paths) {
    return 0;
  }
  let count = 0;
  for (const item of Object.values(paths)) {
    const pathItem = asRecord(item);
    if (!pathItem) {
      continue;
    }
    for (const [key, value] of Object.entries(pathItem)) {
      if (HTTP_METHODS.has(key.toLowerCase()) && asRecord(value)) {
        count += 1;
      }
    }
  }
  return count;
}

function isEmptyObject(value: unknown): boolean {
  const record = asRecord(value);
  return !!record && Object.keys(record).length === 0;
}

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
      }
    }
  }
  return Object.keys(next).length > 0;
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
      const responses: Record<string, unknown> = { ...lockedResponses };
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

  // Apply form tag edits even when other fields stay locked.
  const nextTags = next['tags'];
  if (Array.isArray(nextTags)) {
    if (nextTags.length === 0) {
      delete merged['tags'];
    } else {
      merged['tags'] = nextTags;
    }
  }

  return merged;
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

export function mergeComponentsRich(locked: unknown, next: unknown): unknown {
  const lockedRec = asRecord(locked);
  const nextRec = asRecord(next);
  if (!nextRec) {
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
      if (!nextSchemas || Object.keys(nextSchemas).length === 0) {
        if (lockedSchemas) {
          result['schemas'] = lockedSchemas;
        }
        continue;
      }
      // Form catalog wins: spreading locked keys resurrects renamed/deleted models.
      result['schemas'] = { ...nextSchemas };
      continue;
    }
    if (key === 'securitySchemes') {
      result['securitySchemes'] = mergeSecuritySchemesRich(lockedRec['securitySchemes'], value);
      continue;
    }
    result[key] = value;
  }
  return result;
}

/**
 * Form rebuilds often lose oauth scope descriptions (`write:pets: write:pets`).
 * Keep locked descriptions when the form only has tautological scope text.
 */
function mergeSecuritySchemesRich(locked: unknown, next: unknown): unknown {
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
  const pathsUnchanged =
    previousOps === nextOps && stableJson(lockedDoc.paths) === stableJson(nextDoc.paths);
  const componentsUnchanged =
    stableJson(lockedDoc.components) === stableJson(nextDoc.components);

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

  if (pathsUnchanged && componentsUnchanged && infoRestUnchanged && serversUnchanged) {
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
   * Intentional path clears must re-lock via Code Editor (`applyCodeEditorYaml`).
   */
  if (previousOps > 0 && nextOps === 0 && isEmptyObject(nextDoc.paths)) {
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

  /**
   * Info-only overlay must not run when components/schemas actually changed (Modeling).
   * Empty stubby components from Paths/Info hydrate still count as overlay-safe.
   */
  const infoOnlyOverlay =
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

  const merged: OpenApiDocument = {
    ...lockedDoc,
    info: mergeInfoPreserveUnknown(lockedInfo, nextInfo),
    servers: nextServersMissing ? lockedDoc.servers : nextDoc.servers,
    paths: mergePathsRich(lockedDoc.paths, nextDoc.paths),
    components: mergeComponentsRich(lockedDoc.components, nextDoc.components) as OpenApiDocument['components'],
  };
  if (nextDoc.tags !== undefined) {
    merged.tags = nextDoc.tags;
  }
  if (nextDoc['security'] !== undefined) {
    merged['security'] = nextDoc['security'];
  }

  return dumpYaml(omitApioraStudioExtensions(merged), { lineWidth: -1, noRefs: true });
}

export function mergeOpenApiWithStudioExtensions(
  exportYaml: string,
  persistedYaml: string,
): string {
  const persisted = persistedYaml.trim();
  if (!persisted || persisted === exportYaml.trim()) {
    return exportYaml;
  }
  const exportDoc = tryParseOpenApiPreviewDocument(exportYaml);
  const persistedDoc = tryParseOpenApiPreviewDocument(persisted);
  if (!exportDoc || !persistedDoc) {
    return exportYaml;
  }
  let changed = false;
  const merged: OpenApiDocument = { ...exportDoc };
  for (const [key, value] of Object.entries(persistedDoc)) {
    if (!key.startsWith('x-apiora-')) {
      continue;
    }
    if (stableJson(merged[key]) === stableJson(value)) {
      continue;
    }
    merged[key] = value;
    changed = true;
  }
  if (!changed) {
    return exportYaml;
  }
  return dumpYaml(merged, { lineWidth: -1, noRefs: true });
}

/** Hydrate forms from server + session (includes x-apiora-* for Needs etc.). */
export function resolveHydrateContent(
  projectId: string,
  serverContent: string,
  session: ProjectSpecSessionService,
): string {
  const cached = session.get(projectId);
  if (!cached) {
    return serverContent;
  }

  const exportTrim = cached.exportYaml.trim();
  const persistedTrim = cached.persistedYaml.trim();
  const serverYaml = serverContent.trim();

  if (cached.exportLocked && !exportTrim) {
    return mergeOpenApiWithStudioExtensions(
      EMPTY_OPENAPI_YAML,
      persistedTrim ? cached.persistedYaml : EMPTY_OPENAPI_YAML,
    );
  }

  const sessionOpenApi = (cached.exportLocked && exportTrim ? exportTrim : persistedTrim).trim();
  if (!sessionOpenApi) {
    return serverContent;
  }

  const sessionOps = countOpenApiPathOperations(sessionOpenApi);
  const serverOps = countOpenApiPathOperations(serverYaml);
  if (!cached.exportLocked && sessionOps < serverOps) {
    return serverContent;
  }

  if (cached.exportLocked && exportTrim) {
    return mergeOpenApiWithStudioExtensions(
      cached.exportYaml,
      persistedTrim ? cached.persistedYaml : cached.exportYaml,
    );
  }

  if (persistedTrim && persistedTrim !== serverYaml) {
    return cached.persistedYaml;
  }
  if (exportTrim && exportTrim !== serverYaml) {
    return cached.exportYaml;
  }
  return serverContent;
}

/**
 * Returns in-memory session YAML for tab navigation, or `null` when the server
 * spec must be fetched (first open / empty session / unlocked session behind server).
 */
export function peekSessionHydrateYaml(
  session: ProjectSpecSessionService,
  projectId: string,
): string | null {
  const cached = session.get(projectId);
  if (!cached) {
    return null;
  }

  const persisted = cached.persistedYaml.trim();
  const exported = cached.exportYaml.trim();

  if (cached.exportLocked) {
    if (persisted) {
      return cached.persistedYaml;
    }
    if (exported) {
      return cached.exportYaml;
    }
    // Locked empty paste/clear: still authoritative — avoid refetching the previous server doc.
    return EMPTY_OPENAPI_YAML;
  }

  const sessionOpenApi = (persisted || exported).trim();
  if (!sessionOpenApi) {
    return null;
  }

  // Mirror resolveHydrateContent's stale guard without a network round-trip when possible.
  if (
    cached.lastServerOps != null &&
    countOpenApiPathOperations(sessionOpenApi) < cached.lastServerOps
  ) {
    return null;
  }

  if (persisted) {
    return cached.persistedYaml;
  }
  return cached.exportYaml;
}

function documentFromExportYaml(yaml: string): OpenApiDocument {
  if (isBlankOpenApiYaml(yaml)) {
    return createEmptyOpenApiPreviewDocument();
  }
  const parsed = tryParseOpenApiPreviewDocument(stripApioraStudioExtensionsFromYaml(yaml));
  return parsed ? omitApioraStudioExtensions(parsed) : createEmptyOpenApiPreviewDocument();
}

function snapshotSessionDoc(doc: OpenApiDocument): OpenApiDocument {
  return structuredClone(doc);
}

function withPreservedServerOps(
  previous: ProjectSpecSessionEntry | null | undefined,
  entry: Omit<ProjectSpecSessionEntry, 'lastServerOps'> &
    Pick<Partial<ProjectSpecSessionEntry>, 'lastServerOps'>,
): ProjectSpecSessionEntry {
  return {
    ...entry,
    lastServerOps: entry.lastServerOps ?? previous?.lastServerOps,
  };
}

/** Single session write: `doc` is always derived from `exportYaml` in the same commit. */
function writeSession(
  session: ProjectSpecSessionService,
  projectId: string,
  previous: ProjectSpecSessionEntry | null | undefined,
  entry: {
    exportYaml: string;
    persistedYaml: string;
    exportLocked: boolean;
    origin: ProjectSpecOrigin;
    lastServerOps?: number;
  },
): void {
  session.set(
    projectId,
    withPreservedServerOps(previous, {
      doc: documentFromExportYaml(entry.exportYaml),
      exportYaml: entry.exportYaml,
      persistedYaml: entry.persistedYaml,
      exportLocked: entry.exportLocked,
      origin: entry.origin,
      lastServerOps: entry.lastServerOps,
    }),
  );
}

/** Lock exact Code Editor text as the user-facing contract. */
export function applyCodeEditorYaml(
  session: ProjectSpecSessionService,
  projectId: string,
  editorText: string,
  persistedYaml: string,
): void {
  const previous = session.get(projectId);
  const lockedExport = stripApioraStudioExtensionsFromYaml(editorText);
  writeSession(session, projectId, previous, {
    exportYaml: lockedExport,
    persistedYaml: persistedYaml.trim() || lockedExport || EMPTY_OPENAPI_YAML,
    exportLocked: true,
    origin: 'code',
  });
}

/** Form edit: merge into locked export when present. */
export function applyFormExport(
  session: ProjectSpecSessionService,
  projectId: string,
  exportYaml: string,
  persistedYaml: string,
): void {
  const previous = session.get(projectId);
  const nextPersisted = persistedYaml.trim() || exportYaml;
  const previousExport = previous?.exportYaml?.trim() ?? '';

  if (previous?.exportLocked && !previousExport) {
    writeSession(session, projectId, previous, {
      exportYaml: stripApioraStudioExtensionsFromYaml(
        mergeFormExportIntoLockedDocument(EMPTY_OPENAPI_YAML, exportYaml),
      ),
      persistedYaml: nextPersisted,
      exportLocked: true,
      origin: 'form',
    });
    return;
  }

  if (previousExport && previous) {
    writeSession(session, projectId, previous, {
      exportYaml: stripApioraStudioExtensionsFromYaml(
        mergeFormExportIntoLockedDocument(previous.exportYaml, exportYaml),
      ),
      persistedYaml: nextPersisted,
      exportLocked: true,
      origin: 'form',
    });
    return;
  }

  writeSession(session, projectId, previous, {
    exportYaml: stripApioraStudioExtensionsFromYaml(exportYaml),
    persistedYaml: nextPersisted,
    exportLocked: false,
    origin: 'form',
  });
}

export function hydrateSessionFromServer(
  session: ProjectSpecSessionService,
  projectId: string,
  serverContent: string,
): void {
  const previous = session.get(projectId);
  const serverOps = countOpenApiPathOperations(serverContent);
  if (previous?.exportLocked) {
    writeSession(session, projectId, previous, {
      exportYaml: stripApioraStudioExtensionsFromYaml(previous.exportYaml),
      persistedYaml: previous.persistedYaml || previous.exportYaml || EMPTY_OPENAPI_YAML,
      exportLocked: true,
      origin: previous.origin,
      lastServerOps: serverOps,
    });
    return;
  }

  const stripped = stripApioraStudioExtensionsFromYaml(serverContent);
  writeSession(session, projectId, previous, {
    exportYaml: stripped,
    persistedYaml: serverContent.trim() || EMPTY_OPENAPI_YAML,
    exportLocked: false,
    origin: 'server',
    lastServerOps: serverOps,
  });
}

/**
 * After a step page hydrates forms from `resolveHydrateContent`, sync session.
 * When export is already locked, do not merge a freshly rebuilt form export (Paths
 * stubs would rewrite tags/format). Only refresh persisted studio YAML.
 */
export function bootstrapSessionAfterPageHydrate(
  session: ProjectSpecSessionService,
  projectId: string,
  hydrateContent: string,
  _exportYaml: string,
  persistedYaml: string,
): void {
  const previous = session.get(projectId);
  if (previous?.exportLocked) {
    writeSession(session, projectId, previous, {
      exportYaml: stripApioraStudioExtensionsFromYaml(previous.exportYaml),
      persistedYaml: persistedYaml.trim() || previous.persistedYaml || EMPTY_OPENAPI_YAML,
      exportLocked: true,
      origin: previous.origin,
    });
    return;
  }
  hydrateSessionFromServer(session, projectId, hydrateContent);
}

export function resolveEditorYaml(
  session: ProjectSpecSessionService,
  projectId: string,
  fallbackExportYaml: string,
): string {
  const cached = session.get(projectId);
  if (cached?.exportLocked) {
    return stripApioraStudioExtensionsFromYaml(cached.exportYaml);
  }
  if (cached && !isBlankOpenApiYaml(cached.exportYaml)) {
    return stripApioraStudioExtensionsFromYaml(cached.exportYaml);
  }
  return stripApioraStudioExtensionsFromYaml(fallbackExportYaml);
}

export function resolveSwaggerDoc(
  session: ProjectSpecSessionService,
  projectId: string,
  options: {
    preferCodeYaml?: string;
    codeEditorOpen?: boolean;
    buildFromForm: () => OpenApiDocument;
  },
): OpenApiDocument {
  const toDoc = (yaml: string): OpenApiDocument | null => {
    const parsed = tryParseOpenApiPreviewDocument(stripApioraStudioExtensionsFromYaml(yaml));
    return parsed ? omitApioraStudioExtensions(parsed) : null;
  };

  if (options.codeEditorOpen) {
    const codeYaml = options.preferCodeYaml ?? '';
    if (isBlankOpenApiYaml(codeYaml)) {
      return createEmptyOpenApiPreviewDocument();
    }
    const fromCode = toDoc(codeYaml);
    if (fromCode) {
      return fromCode;
    }
    // Invalid YAML: keep last valid session document (do not overlay a stubby form rebuild).
  } else if (options.preferCodeYaml?.trim()) {
    const fromCode = toDoc(options.preferCodeYaml);
    if (fromCode) {
      return fromCode;
    }
  }

  const cached = session.get(projectId);
  if (cached?.exportLocked && isBlankOpenApiYaml(cached.exportYaml)) {
    return createEmptyOpenApiPreviewDocument();
  }
  if (cached?.doc) {
    return snapshotSessionDoc(cached.doc);
  }
  if (cached && !isBlankOpenApiYaml(cached.exportYaml)) {
    const fromSession = toDoc(cached.exportYaml);
    if (fromSession) {
      return fromSession;
    }
  }

  return omitApioraStudioExtensions(options.buildFromForm());
}

/** Alias used by older call sites during migration. */
export const resolveProjectSpecContent = resolveHydrateContent;
export const resolveCodeEditorYaml = resolveEditorYaml;
export const resolveSwaggerPreviewDocument = resolveSwaggerDoc;
export const applyFormYamlToSession = applyFormExport;

export function syncProjectSpecSession(
  session: ProjectSpecSessionService,
  projectId: string,
  exportYaml: string,
  persistedYaml: string,
  options: {
    lockExportYaml?: string;
    applyFormExport?: boolean;
    unlockExport?: boolean;
    preserveLockedExport?: boolean;
  } = {},
): { exportLocked: boolean } {
  if (options.lockExportYaml !== undefined) {
    applyCodeEditorYaml(session, projectId, options.lockExportYaml, persistedYaml);
    return { exportLocked: true };
  }
  if (options.preserveLockedExport && session.get(projectId)?.exportLocked) {
    const previous = session.get(projectId)!;
    writeSession(session, projectId, previous, {
      exportYaml: stripApioraStudioExtensionsFromYaml(previous.exportYaml),
      persistedYaml: persistedYaml.trim() || previous.persistedYaml || EMPTY_OPENAPI_YAML,
      exportLocked: true,
      origin: previous.origin,
    });
    return { exportLocked: true };
  }
  if (options.applyFormExport || options.unlockExport) {
    applyFormExport(session, projectId, exportYaml, persistedYaml);
    return { exportLocked: true };
  }
  hydrateSessionFromServer(session, projectId, persistedYaml || exportYaml);
  return { exportLocked: session.get(projectId)?.exportLocked ?? false };
}
