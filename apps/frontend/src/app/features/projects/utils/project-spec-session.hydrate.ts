import { stripApioraStudioExtensionsFromYaml, type OpenApiDocument } from '@apiora/studio-spec';

import { dump as dumpYaml } from 'js-yaml';

import type { ProjectSpecSessionService } from '../services/project-spec-session.service';
import {
  countOpenApiPathOperations,
  EMPTY_OPENAPI_YAML,
  stableJson,
  tryParseOpenApiPreviewDocument,
} from './project-spec-session.parse';

export function mergeOpenApiWithStudioExtensions(
  exportYaml: string,
  persistedYaml: string,
): string {
  // A targeted Modeling mutation already carries the exact export plus studio blocks.
  if (stripApioraStudioExtensionsFromYaml(persistedYaml) === exportYaml) return persistedYaml;
  const persisted = persistedYaml.trim();
  if (!persisted || persisted === exportYaml.trim()) {
    return exportYaml;
  }
  const exportDoc = tryParseOpenApiPreviewDocument(exportYaml);
  const persistedDoc = tryParseOpenApiPreviewDocument(persistedYaml);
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
