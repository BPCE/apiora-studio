import {
  buildProjectPersistedYaml,
  loadSpecSnapshotsFromYaml,
  parseInfoFromOpenApiYaml,
  type OpenApiInfoForm,
  type OpenApiProjectSpecSnapshots,
  type OpenApiSpecExtras,
} from '@apiora/studio-spec';
import { map, Observable, switchMap } from 'rxjs';

import type { Project, ProjectStep } from '@apiora/contracts';

import type { ProjectsService } from '../services/projects.service';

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
 * Loads the latest spec from the API, merges only the caller's section with server state,
 * then persists. Avoids stale tab snapshots overwriting concurrent edits.
 */
export function persistProjectStepSpec(
  projectsService: ProjectsService,
  project: Project,
  currentStep: ProjectStep,
  mergeWithServer: PersistSpecMerge,
): Observable<{
  yaml: string;
  project: Project;
  info: OpenApiInfoForm;
  snapshots: OpenApiProjectSpecSnapshots;
}> {
  return projectsService.getSpec(project.id).pipe(
    switchMap((spec) => {
      const server = parseServerSpecState(spec.content);
      const { info, snapshots } = mergeWithServer(server);
      const yaml = buildProjectPersistedYaml(info, snapshots);
      return projectsService.saveSpec(project.id, yaml).pipe(
        switchMap(() => projectsService.update(project.id, { currentStep })),
        map((updated) => ({ yaml, project: updated, info, snapshots })),
      );
    }),
  );
}
