import { Injectable } from '@angular/core';
import type { Project } from '@apiora/contracts';
import type { OpenApiProjectSpecSnapshots } from '@apiora/studio-spec';

export type ProjectWorkspaceEntry = {
  project: Project;
  /** Fingerprint of the session YAML used to build `snapshots`. */
  sessionFingerprint: string;
  /** Hydrated YAML last used to populate step forms. */
  hydrateContent: string;
  snapshots: OpenApiProjectSpecSnapshots;
};

/**
 * In-memory workspace cache for the open project editor.
 * Derived from the session document; survives journey-step route changes so we can
 * skip YAML re-parse on tab switches when the session revision is unchanged.
 */
@Injectable({ providedIn: 'root' })
export class ProjectWorkspaceStore {
  private entry: ProjectWorkspaceEntry | null = null;

  get(projectId: string): ProjectWorkspaceEntry | null {
    if (!this.entry || this.entry.project.id !== projectId) {
      return null;
    }
    return this.entry;
  }

  set(entry: ProjectWorkspaceEntry): void {
    this.entry = entry;
  }

  /** Keep project metadata fresh without dropping parsed snapshots. */
  patchProject(project: Project): void {
    if (!this.entry || this.entry.project.id !== project.id) {
      return;
    }
    this.entry = { ...this.entry, project };
  }

  clear(projectId?: string): void {
    if (!projectId || this.entry?.project.id === projectId) {
      this.entry = null;
    }
  }
}
