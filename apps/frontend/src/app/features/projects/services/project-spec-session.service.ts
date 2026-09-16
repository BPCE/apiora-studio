import { Injectable } from '@angular/core';

import type { OpenApiDocument } from '@apiora/studio-spec';

export type ProjectSpecOrigin = 'form' | 'code' | 'server';

export type ProjectSpecSessionEntry = {
  /**
   * Canonical user-facing OpenAPI object (never contains x-apiora-*).
   * Form, Code Editor, and Swagger are projections of this document.
   * Always written atomically with `exportYaml` / `persistedYaml`.
   */
  doc: OpenApiDocument;
  /** User-facing OpenAPI YAML (never contains x-apiora-*). Dump/patch of `doc`. */
  exportYaml: string;
  /** Full persisted document including x-apiora-* studio extensions. */
  persistedYaml: string;
  /**
   * When true, exportYaml is the locked contract (paste / YAML edit / clear).
   * Form patches merge into it; tab navigation must not resurrect server content.
   */
  exportLocked: boolean;
  /** Last writer that committed this entry. */
  origin: ProjectSpecOrigin;
  /**
   * Path-operation count from the last successful server `getSpec`.
   * Used to skip re-fetch on tab switch unless the unlocked session fell behind.
   */
  lastServerOps?: number;
};

@Injectable({ providedIn: 'root' })
export class ProjectSpecSessionService {
  private readonly entries = new Map<string, ProjectSpecSessionEntry>();
  /** Bumped on every set/clear — cheap cache key (avoids comparing multi-MB YAML). */
  private revision = 0;

  get(projectId: string): ProjectSpecSessionEntry | null {
    return this.entries.get(projectId) ?? null;
  }

  getRevision(): number {
    return this.revision;
  }

  set(projectId: string, entry: ProjectSpecSessionEntry): void {
    this.revision += 1;
    this.entries.set(projectId, entry);
  }

  clear(projectId?: string): void {
    this.revision += 1;
    if (projectId) {
      this.entries.delete(projectId);
      return;
    }
    this.entries.clear();
  }
}
