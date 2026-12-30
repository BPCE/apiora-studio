import { Injectable, signal } from '@angular/core';

import { isOpenApiStudioContentTooLarge, type ProjectSpecResponse } from '@apiora/contracts';
import type { ModelingYamlDocument, OpenApiDocument } from '@apiora/studio-spec';

import { sessionCandidate } from '../utils/project-spec-session.hydrate';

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
  private readonly revision = signal(0);
  // Only GET/PUT responses carry a server revision. Hydrated form snapshots do not.
  private readonly serverSpecs = new Map<string, ProjectSpecResponse>();
  private readonly acknowledgedYaml = new Map<string, string>();

  private readonly modelingDocuments = new Map<
    string,
    { entry: ProjectSpecSessionEntry; document: ModelingYamlDocument }
  >();

  private readonly oversizedDrafts = new Map<string, string>();

  savedSource(projectId: string): string | undefined {
    return this.serverSpecs.get(projectId)?.content;
  }

  hasOversizedDraft(projectId: string): boolean {
    this.revision();
    if (this.recoveryDraft(projectId)) return true;
    const entry = this.get(projectId);
    return (
      !!entry &&
      entry.origin !== 'server' &&
      sessionCandidate(entry) !== this.getAcknowledgedYaml(projectId) &&
      isOpenApiStudioContentTooLarge(sessionCandidate(entry))
    );
  }

  workingSource(projectId: string): string | undefined {
    const entry = this.get(projectId);
    return (entry && sessionCandidate(entry)) || undefined;
  }

  recoveryDraft(projectId: string): string | undefined {
    return this.oversizedDrafts.get(projectId);
  }

  setRecoveryDraft(projectId: string, text: string | undefined): void {
    if (text === undefined) this.oversizedDrafts.delete(projectId);
    else this.oversizedDrafts.set(projectId, text);
  }

  rememberServerSpec(projectId: string, spec: ProjectSpecResponse): void {
    if (spec.format !== 'yaml' || !spec.specRevision) return;
    const previous = this.serverSpecs.get(projectId)?.specRevision;
    if (!previous || BigInt(spec.specRevision) >= BigInt(previous))
      this.serverSpecs.set(projectId, spec);
  }

  sourceForRevision(projectId: string, revision: string | undefined): string | undefined {
    const spec = this.serverSpecs.get(projectId);
    return spec && revision && spec.specRevision === revision ? spec.content : undefined;
  }

  getAcknowledgedYaml(projectId: string): string | undefined {
    return this.acknowledgedYaml.get(projectId);
  }

  acknowledgeYaml(projectId: string, yaml: string): void {
    this.acknowledgedYaml.set(projectId, yaml);
  }

  getModelingDocument(
    projectId: string,
    create?: (entry: ProjectSpecSessionEntry) => ModelingYamlDocument,
  ): ModelingYamlDocument | null {
    const entry = this.get(projectId);
    if (!entry) return null;
    const cached = this.modelingDocuments.get(projectId);
    if (cached?.entry === entry) return cached.document;
    if (!create) return null;
    try {
      const document = create(entry);
      if (this.get(projectId) !== entry) return null;
      this.modelingDocuments.clear();
      this.modelingDocuments.set(projectId, { entry, document });
      return document;
    } catch {
      return null;
    }
  }

  /** Publish all representations under the same local identity, or reject a stale transaction. */
  commitModelingDocument(
    projectId: string,
    expected: ProjectSpecSessionEntry,
    entry: ProjectSpecSessionEntry,
    document: ModelingYamlDocument,
  ): boolean {
    if (this.get(projectId) !== expected || document.source !== entry.persistedYaml) return false;
    this.set(projectId, entry);
    this.modelingDocuments.clear();
    this.modelingDocuments.set(projectId, { entry, document });
    return true;
  }

  releaseModelingDocument(projectId: string): void {
    this.modelingDocuments.delete(projectId);
  }

  get(projectId: string): ProjectSpecSessionEntry | null {
    return this.entries.get(projectId) ?? null;
  }

  getRevision(): number {
    return this.revision();
  }

  set(projectId: string, entry: ProjectSpecSessionEntry): void {
    this.revision.update((value) => value + 1);
    this.entries.set(projectId, entry);
    this.modelingDocuments.delete(projectId);
  }

  clear(projectId?: string): void {
    this.revision.update((value) => value + 1);
    if (projectId) {
      this.entries.delete(projectId);
      this.oversizedDrafts.delete(projectId);
      this.serverSpecs.delete(projectId);
      this.acknowledgedYaml.delete(projectId);
      this.modelingDocuments.delete(projectId);
      return;
    }
    this.entries.clear();
    this.oversizedDrafts.clear();
    this.serverSpecs.clear();
    this.acknowledgedYaml.clear();
    this.modelingDocuments.clear();
  }
}
