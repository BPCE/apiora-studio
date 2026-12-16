import { inspectModelingYaml } from './modeling-yaml-safety';
import {
  createEmptyProjectSpecSnapshots,
  loadSpecSnapshotsFromYaml,
  type OpenApiProjectSpecSnapshots,
} from '@apiora/studio-spec';
import type { Project, ProjectSpecResponse } from '@apiora/contracts';
import { map, Observable, of, switchMap } from 'rxjs';

import type { ProjectsService } from '../services/projects.service';
import type { ProjectSpecSessionService } from '../services/project-spec-session.service';
import type { ProjectWorkspaceStore } from '../services/project-workspace.store';
import { peekSessionHydrateYaml, resolveHydrateContent } from './project-spec-session.engine';

export type ProjectWorkspaceBundle = {
  project: Project;
  hydrateContent: string;
  snapshots: OpenApiProjectSpecSnapshots;
  /** True when snapshots were reused from the in-memory workspace store (no YAML re-parse). */
  fromCache: boolean;
};

/** Stable key for the current in-memory session document (revision, not YAML bytes). */
export function buildProjectSessionFingerprint(
  specSession: ProjectSpecSessionService,
  projectId: string,
): string | null {
  if (!specSession.get(projectId)) {
    return null;
  }
  return `${projectId}:${specSession.getRevision()}`;
}

/**
 * Instant tab-switch path: reuse cached snapshots when the session document is unchanged.
 */
export function tryReadWarmProjectWorkspace(
  projectId: string,
  specSession: ProjectSpecSessionService,
  workspaceStore: ProjectWorkspaceStore,
): ProjectWorkspaceBundle | null {
  const cached = workspaceStore.get(projectId);
  if (!cached) {
    return null;
  }

  const fingerprint = buildProjectSessionFingerprint(specSession, projectId);
  if (fingerprint === null || fingerprint !== cached.sessionFingerprint) {
    return null;
  }

  // Session still requires a server fetch (stale unlocked / empty).
  if (peekSessionHydrateYaml(specSession, projectId) === null) {
    return null;
  }

  return {
    project: cached.project,
    hydrateContent: cached.hydrateContent,
    snapshots: cached.snapshots,
    fromCache: true,
  };
}

/**
 * Cold/warm network path: fetch project (+ spec when needed), parse once, cache snapshots.
 */
export function fetchProjectWorkspaceBundle$(
  projectId: string,
  projectsService: ProjectsService,
  specSession: ProjectSpecSessionService,
  workspaceStore: ProjectWorkspaceStore,
): Observable<ProjectWorkspaceBundle> {
  const peek = peekSessionHydrateYaml(specSession, projectId);

  return projectsService.get(projectId).pipe(
    switchMap((project) => {
      if (peek !== null) {
        return of({ project, specContent: peek });
      }
      return projectsService
        .getSpec(projectId)
        .pipe(map((spec: ProjectSpecResponse) => ({ project, specContent: spec.content })));
    }),
    map(({ project, specContent }) => {
      const sourceSafe = inspectModelingYaml(specContent).safe;
      const hydrateContent = sourceSafe
        ? resolveHydrateContent(projectId, specContent, specSession)
        : specContent;
      const fingerprintBefore = buildProjectSessionFingerprint(specSession, projectId);
      const existing = workspaceStore.get(projectId);
      const canReuseSnapshots =
        !!existing &&
        existing.sessionFingerprint === fingerprintBefore &&
        existing.hydrateContent === hydrateContent;
      const snapshots = canReuseSnapshots
        ? existing.snapshots
        : (hydrateContent === specContent ? sourceSafe : inspectModelingYaml(hydrateContent).safe)
          ? loadSpecSnapshotsFromYaml(hydrateContent)
          : createEmptyProjectSpecSnapshots();

      // Caller should refresh fingerprint after bootstrapSessionAfterPageHydrate via
      // `rememberProjectWorkspaceBundle`.
      workspaceStore.set({
        project,
        sessionFingerprint: fingerprintBefore ?? `pending:${projectId}`,
        hydrateContent,
        snapshots,
      });

      return {
        project,
        hydrateContent,
        snapshots,
        fromCache: canReuseSnapshots,
      };
    }),
  );
}

/** Call after session bootstrap so the next tab switch hits the warm path. */
export function rememberProjectWorkspaceBundle(
  projectId: string,
  project: Project,
  hydrateContent: string,
  snapshots: OpenApiProjectSpecSnapshots,
  specSession: ProjectSpecSessionService,
  workspaceStore: ProjectWorkspaceStore,
): void {
  const fingerprint = buildProjectSessionFingerprint(specSession, projectId);
  if (fingerprint === null) {
    return;
  }
  workspaceStore.set({
    project,
    sessionFingerprint: fingerprint,
    hydrateContent,
    snapshots,
  });
}
