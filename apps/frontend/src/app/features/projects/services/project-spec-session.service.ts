import { Injectable } from '@angular/core';

export type ProjectSpecSessionEntry = {
  /** User-facing OpenAPI YAML (never contains x-apiora-*). */
  exportYaml: string;
  /** Full persisted document including x-apiora-* studio extensions. */
  persistedYaml: string;
  /**
   * When true, exportYaml is the locked contract (paste / YAML edit / clear).
   * Form patches merge into it; tab navigation must not resurrect server content.
   */
  exportLocked: boolean;
  /**
   * Path-operation count from the last successful server `getSpec`.
   * Used to skip re-fetch on tab switch unless the unlocked session fell behind.
   */
  lastServerOps?: number;
};

@Injectable({ providedIn: 'root' })
export class ProjectSpecSessionService {
  private readonly entries = new Map<string, ProjectSpecSessionEntry>();

  get(projectId: string): ProjectSpecSessionEntry | null {
    return this.entries.get(projectId) ?? null;
  }

  set(projectId: string, entry: ProjectSpecSessionEntry): void {
    this.entries.set(projectId, entry);
  }

  clear(projectId?: string): void {
    if (projectId) {
      this.entries.delete(projectId);
      return;
    }
    this.entries.clear();
  }
}
