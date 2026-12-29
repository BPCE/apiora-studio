import {
  inspectModelingGraph,
  mergeModelingStudioYaml,
  omitApioraStudioExtensions,
  stripApioraStudioExtensionsFromYaml,
  type OpenApiDocument,
  type OpenApiSecurityForm,
} from '@apiora/studio-spec';

import type {
  ProjectSpecOrigin,
  ProjectSpecSessionEntry,
  ProjectSpecSessionService,
} from '../services/project-spec-session.service';
import { mergeOpenApiWithStudioExtensions } from './project-spec-session.hydrate';
import {
  mergeFormExportIntoLockedDocument,
  type FormExportMergeOptions,
} from './project-spec-session.merge';
import {
  countOpenApiPathOperations,
  createEmptyOpenApiPreviewDocument,
  EMPTY_OPENAPI_YAML,
  isBlankOpenApiYaml,
  tryParseOpenApiPreviewDocument,
} from './project-spec-session.parse';
import { patchSecurityYaml } from './project-spec-session.security';

function documentFromExportYaml(yaml: string): OpenApiDocument {
  if (isBlankOpenApiYaml(yaml)) {
    return createEmptyOpenApiPreviewDocument();
  }
  const parsed = tryParseOpenApiPreviewDocument(stripApioraStudioExtensionsFromYaml(yaml));
  return parsed ? omitApioraStudioExtensions(parsed) : createEmptyOpenApiPreviewDocument();
}

function snapshotSessionDoc(doc: OpenApiDocument): OpenApiDocument {
  return inspectModelingGraph(doc).safe
    ? structuredClone(doc)
    : createEmptyOpenApiPreviewDocument();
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
  persistedYaml?: string,
): void {
  const previous = session.get(projectId);
  const lockedExport = stripApioraStudioExtensionsFromYaml(editorText);
  // A public edit does not write Studio forms. Only carry actual private source forward.
  const donor = persistedYaml ?? previous?.persistedYaml ?? editorText;
  const visible = isBlankOpenApiYaml(lockedExport) ? EMPTY_OPENAPI_YAML : lockedExport;
  writeSession(session, projectId, previous, {
    exportYaml: lockedExport,
    persistedYaml: donor.includes('x-apiora-')
      ? mergeOpenApiWithStudioExtensions(visible, donor)
      : visible,
    exportLocked: true,
    origin: 'code',
  });
}

export function applySecurityFormEdit(
  session: ProjectSpecSessionService,
  projectId: string,
  before: OpenApiSecurityForm,
  after: OpenApiSecurityForm,
): void {
  const previous = session.get(projectId);
  const source =
    previous && !isBlankOpenApiYaml(previous.exportYaml)
      ? mergeModelingStudioYaml(previous.exportYaml, previous.persistedYaml)
      : EMPTY_OPENAPI_YAML;
  const persistedYaml = patchSecurityYaml(source, before, after);
  writeSession(session, projectId, previous, {
    exportYaml: stripApioraStudioExtensionsFromYaml(persistedYaml),
    persistedYaml,
    exportLocked: true,
    origin: 'form',
  });
}

/** Form edit: merge into locked export when present. */
export function applyFormExport(
  session: ProjectSpecSessionService,
  projectId: string,
  exportYaml: string,
  persistedYaml: string,
  options?: FormExportMergeOptions,
): void {
  const previous = session.get(projectId);
  const nextPersisted = isBlankOpenApiYaml(persistedYaml) ? exportYaml : persistedYaml;
  const previousExport = previous?.exportYaml?.trim() ?? '';

  if (previous?.exportLocked && !previousExport) {
    writeSession(session, projectId, previous, {
      exportYaml: stripApioraStudioExtensionsFromYaml(
        mergeFormExportIntoLockedDocument(EMPTY_OPENAPI_YAML, exportYaml, options),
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
        mergeFormExportIntoLockedDocument(previous.exportYaml, exportYaml, options),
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
    persistedYaml: isBlankOpenApiYaml(serverContent) ? EMPTY_OPENAPI_YAML : serverContent,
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
  _exportYaml?: string,
  persistedYaml = hydrateContent,
): void {
  const previous = session.get(projectId);
  if (previous?.exportLocked) {
    writeSession(session, projectId, previous, {
      exportYaml: stripApioraStudioExtensionsFromYaml(previous.exportYaml),
      persistedYaml: isBlankOpenApiYaml(persistedYaml)
        ? previous.persistedYaml || EMPTY_OPENAPI_YAML
        : persistedYaml,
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
    return parsed && inspectModelingGraph(parsed).safe ? omitApioraStudioExtensions(parsed) : null;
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
