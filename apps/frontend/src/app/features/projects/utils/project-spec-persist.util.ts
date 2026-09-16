import {
  loadSpecSnapshotsFromYaml,
  parseInfoFromOpenApiYaml,
  type OpenApiInfoForm,
  type OpenApiProjectSpecSnapshots,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import { map, Observable, switchMap } from 'rxjs';

import type { Project, ProjectStep } from '@apiora/contracts';

import type { ProjectSpecSessionService } from '../services/project-spec-session.service';
import type { ProjectsService } from '../services/projects.service';
import {
  EMPTY_OPENAPI_YAML,
  isBlankOpenApiYaml,
  mergeOpenApiWithStudioExtensions,
} from './project-spec-session.engine';

export { bindProjectSpecUnloadGuard, createSerialPersist } from './project-spec-save.queue';

export {
  applyCodeEditorYaml,
  applyFormExport,
  applyFormYamlToSession,
  bootstrapSessionAfterPageHydrate,
  createEmptyOpenApiPreviewDocument,
  EMPTY_OPENAPI_YAML,
  hydrateSessionFromServer,
  isBlankOpenApiYaml,
  mergeComponentsRich,
  mergeFormExportIntoLockedDocument,
  mergeInfoPreserveUnknown,
  mergeOpenApiWithStudioExtensions,
  mergePathsRich,
  patchOpenApiYamlInfoScalar,
  patchOpenApiYamlInfoTitle,
  replaceYamlRootMapping,
  resolveCodeEditorYaml,
  resolveEditorYaml,
  resolveHydrateContent,
  peekSessionHydrateYaml,
  resolveProjectSpecContent,
  resolveSwaggerDoc,
  resolveSwaggerPreviewDocument,
  syncProjectSpecSession,
  tryParseOpenApiPreviewDocument,
} from './project-spec-session.engine';

/**
 * OpenAPI `info.title` is the contract source of truth; fall back to project metadata.
 */
export function resolveOpenApiInfoTitle(projectTitle: string, yamlInfoTitle: string): string {
  const yamlTitle = yamlInfoTitle.trim();
  const dbTitle = projectTitle.trim();
  return yamlTitle || dbTitle;
}

/** Resolve info fields for forms when loading a step page. */
export function mergeInfoWithLatestProjectState(
  project: Project,
  specContent: string,
): OpenApiInfoForm {
  const parsed = parseInfoFromOpenApiYaml(specContent);
  return {
    ...parsed,
    title: resolveOpenApiInfoTitle(project.title, parsed.title),
  };
}

export interface ServerSpecState {
  info: OpenApiInfoForm;
  snapshots: OpenApiProjectSpecSnapshots;
}

export function parseServerSpecState(content: string): ServerSpecState {
  return {
    info: parseInfoFromOpenApiYaml(content),
    snapshots: loadSpecSnapshotsFromYaml(content),
  };
}

export type PersistSpecMergeResult = {
  info: OpenApiInfoForm;
  snapshots: OpenApiProjectSpecSnapshots;
};

export type PersistSpecMerge = (server: ServerSpecState) => PersistSpecMergeResult;

export type StudioExtensionSnapshots = Pick<
  OpenApiProjectSpecSnapshots,
  | 'needs'
  | 'endpoints'
  | 'modelingRequestBodies'
  | 'modelingResponses'
  | 'modelingParameters'
>;

export function pickStudioExtensionSnapshots(
  snapshots: OpenApiProjectSpecSnapshots,
): StudioExtensionSnapshots {
  return {
    needs: snapshots.needs,
    endpoints: snapshots.endpoints,
    modelingRequestBodies: snapshots.modelingRequestBodies,
    modelingResponses: snapshots.modelingResponses,
    modelingParameters: snapshots.modelingParameters,
  };
}

export function withStudioExtensionSnapshots(
  base: StudioExtensionSnapshots,
  patch: Partial<StudioExtensionSnapshots>,
): StudioExtensionSnapshots {
  return {
    needs: patch.needs ?? base.needs,
    endpoints: patch.endpoints ?? base.endpoints,
    modelingRequestBodies: patch.modelingRequestBodies ?? base.modelingRequestBodies,
    modelingResponses: patch.modelingResponses ?? base.modelingResponses,
    modelingParameters: patch.modelingParameters ?? base.modelingParameters,
  };
}

export function mergeOpenApiSpecExtras(
  base: OpenApiSpecExtras,
  patch: Partial<OpenApiSpecExtras>,
): OpenApiSpecExtras {
  const merged: OpenApiSpecExtras = {
    paths: patch.paths ?? base.paths,
    components: patch.components ?? base.components,
    tags: patch.tags ?? base.tags,
  };

  if (patch.security !== undefined) {
    merged.security = patch.security;
  } else if (base.security !== undefined) {
    merged.security = base.security;
  }

  if (patch.passthrough !== undefined) {
    merged.passthrough = patch.passthrough;
  } else if (base.passthrough !== undefined) {
    merged.passthrough = base.passthrough;
  }

  return merged;
}

export type LocalOpenApiDocumentState = {
  info: OpenApiInfoForm;
  specVersion: string;
  specExtras: OpenApiSpecExtras;
};

export function mergeServerWithLocalDocumentState(
  server: ServerSpecState,
  local: LocalOpenApiDocumentState,
  patch: Partial<StudioExtensionSnapshots> = {},
): PersistSpecMergeResult {
  return {
    info: local.info,
    snapshots: {
      ...server.snapshots,
      specVersion: local.specVersion,
      specExtras: local.specExtras,
      ...patch,
    },
  };
}

/**
 * YAML to PUT: locked export contract plus studio extensions.
 * Do not persist a form rebuild — that drops tags.externalDocs, examples, etc.
 */
export function resolveSessionPersistYaml(
  session: ProjectSpecSessionService,
  projectId: string,
  fallbackYaml: string,
): string {
  const entry = session.get(projectId);
  if (!entry) {
    return fallbackYaml;
  }

  const exportYaml = entry.exportLocked && isBlankOpenApiYaml(entry.exportYaml)
    ? EMPTY_OPENAPI_YAML
    : entry.exportYaml;
  const merged = mergeOpenApiWithStudioExtensions(exportYaml, entry.persistedYaml);
  return merged.trim() || fallbackYaml;
}

/**
 * Persist the live session YAML. Do not GET/rebuild from disk: that resurrects the
 * previous spec after a Code Editor paste (session is current, disk is stale).
 */
export function persistProjectStepSpec(
  projectsService: ProjectsService,
  project: Project,
  currentStep: ProjectStep,
  yaml: string,
): Observable<{
  yaml: string;
  project: Project;
  info: OpenApiInfoForm;
  snapshots: OpenApiProjectSpecSnapshots;
}> {
  const content = yaml.trim();
  return projectsService.saveSpec(project.id, content).pipe(
    switchMap(() => projectsService.update(project.id, { currentStep })),
    map((updated) => {
      const parsed = parseServerSpecState(content);
      return { yaml: content, project: updated, info: parsed.info, snapshots: parsed.snapshots };
    }),
  );
}
