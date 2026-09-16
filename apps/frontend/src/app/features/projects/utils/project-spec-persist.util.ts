import {
  loadSpecSnapshotsFromYaml,
  parseInfoFromOpenApiYaml,
  type OpenApiInfoForm,
  type OpenApiProjectSpecSnapshots,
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
  bootstrapSessionAfterPageHydrate,
  EMPTY_OPENAPI_YAML,
  hydrateSessionFromServer,
  isBlankOpenApiYaml,
  mergeOpenApiWithStudioExtensions,
  resolveEditorYaml,
  resolveHydrateContent,
  peekSessionHydrateYaml,
  resolveSwaggerDoc,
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
export type PersistProjectStepSpecResult = {
  yaml: string;
  project: Project;
  info: OpenApiInfoForm;
  snapshots: OpenApiProjectSpecSnapshots;
};

export function persistProjectStepSpec(
  projectsService: ProjectsService,
  project: Project,
  currentStep: ProjectStep,
  yaml: string,
): Observable<PersistProjectStepSpecResult> {
  const content = yaml.trim();
  return projectsService.saveSpec(project.id, content).pipe(
    switchMap(() => projectsService.update(project.id, { currentStep })),
    map((updated) => {
      const parsed = parseServerSpecState(content);
      return { yaml: content, project: updated, info: parsed.info, snapshots: parsed.snapshots };
    }),
  );
}

export {
  createProjectSpecPersistHost,
  PROJECT_SPEC_AUTO_SAVE_DEBOUNCE_MS,
  type ProjectSpecPersistSaved,
} from './project-spec-persist.host';
