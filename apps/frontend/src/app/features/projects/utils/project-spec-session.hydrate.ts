import { stripApioraStudioExtensionsFromYaml } from '@apiora/studio-spec';

import { dump as dumpYaml } from 'js-yaml';
import { isMap, parseDocument } from 'yaml';

import type { ProjectSpecSessionService } from '../services/project-spec-session.service';
import {
  countOpenApiPathOperations,
  EMPTY_OPENAPI_YAML,
  isBlankOpenApiYaml,
  tryParseOpenApiPreviewDocument,
} from './project-spec-session.parse';

export function mergeOpenApiWithStudioExtensions(
  exportYaml: string,
  persistedYaml: string,
): string {
  // A targeted Modeling mutation already carries the exact export plus studio blocks.
  if (stripApioraStudioExtensionsFromYaml(persistedYaml) === exportYaml) return persistedYaml;
  if (!persistedYaml.includes('x-apiora-')) {
    return exportYaml;
  }
  const exportDoc = tryParseOpenApiPreviewDocument(exportYaml);
  const persistedDoc = tryParseOpenApiPreviewDocument(persistedYaml);
  if (!exportDoc || !persistedDoc) {
    return exportYaml;
  }
  const metadata = Object.fromEntries(
    Object.entries(persistedDoc).filter(
      ([key]) => key.startsWith('x-apiora-') && !Object.hasOwn(exportDoc, key),
    ),
  );
  if (!Object.keys(metadata).length) return exportYaml;

  // Serialize only the private payload. Never add a newline to a final block scalar.
  const root = parseDocument(exportYaml).contents;
  if (!isMap(root) || !root.range) return exportYaml;
  if (root.flow) {
    const start = root.range[0] + 1;
    const fields = JSON.stringify(metadata).slice(1, -1);
    return (
      exportYaml.slice(0, start) + fields + (root.items.length ? ',' : '') + exportYaml.slice(start)
    );
  }
  const newline = exportYaml.includes('\r\n') ? '\r\n' : '\n';
  const start = exportYaml.lastIndexOf('\n', root.range[0] - 1) + 1;
  const indent = exportYaml.slice(start, root.range[0]).match(/^ */)?.[0] ?? '';
  const block = dumpYaml(metadata, { lineWidth: -1, noRefs: true })
    .replace(/^(?=.)/gm, indent)
    .replaceAll('\n', newline);
  // Trailing comments lie outside the root node range. Keep public line numbers intact.
  const offset =
    exportYaml.endsWith('\n') && !/^\.\.\.(?:\s|$)/m.test(exportYaml)
      ? exportYaml.length
      : root.range[0] - indent.length;
  return exportYaml.slice(0, offset) + block + exportYaml.slice(offset);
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

  const { exportYaml, persistedYaml } = cached;
  const hasExport = !isBlankOpenApiYaml(exportYaml);
  const hasPersisted = !isBlankOpenApiYaml(persistedYaml);

  if (cached.exportLocked && !hasExport) {
    return mergeOpenApiWithStudioExtensions(
      EMPTY_OPENAPI_YAML,
      hasPersisted ? cached.persistedYaml : EMPTY_OPENAPI_YAML,
    );
  }

  const sessionOpenApi = cached.exportLocked && hasExport ? exportYaml : persistedYaml;
  if (isBlankOpenApiYaml(sessionOpenApi)) {
    return serverContent;
  }

  const sessionOps = countOpenApiPathOperations(sessionOpenApi);
  const serverOps = countOpenApiPathOperations(serverContent);
  if (!cached.exportLocked && sessionOps < serverOps) {
    return serverContent;
  }

  if (cached.exportLocked && hasExport) {
    return mergeOpenApiWithStudioExtensions(
      cached.exportYaml,
      hasPersisted ? cached.persistedYaml : cached.exportYaml,
    );
  }

  if (hasPersisted && persistedYaml !== serverContent) {
    return cached.persistedYaml;
  }
  if (hasExport && exportYaml !== serverContent) {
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

  const sessionOpenApi = isBlankOpenApiYaml(cached.persistedYaml)
    ? cached.exportYaml
    : cached.persistedYaml;
  if (isBlankOpenApiYaml(sessionOpenApi)) {
    return cached.exportLocked ? EMPTY_OPENAPI_YAML : null;
  }
  if (cached.exportLocked) return sessionOpenApi;

  // Mirror resolveHydrateContent's stale guard without a network round-trip when possible.
  if (
    cached.lastServerOps != null &&
    countOpenApiPathOperations(sessionOpenApi) < cached.lastServerOps
  ) {
    return null;
  }

  return sessionOpenApi;
}
