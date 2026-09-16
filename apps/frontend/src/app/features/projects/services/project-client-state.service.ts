import { Injectable, inject, signal } from '@angular/core';
import type { Project } from '@apiora/contracts';
import type { Observable } from 'rxjs';

import { ProjectLintBadgeService } from './project-lint-badge.service';
import { ProjectSpecSessionService } from './project-spec-session.service';
import { ProjectWorkspaceStore } from './project-workspace.store';

export function pickMostRecentlyUpdatedProject(items: readonly Project[]): Project | null {
  if (items.length === 0) {
    return null;
  }

  return items.reduce((latest, item) =>
    new Date(item.updatedAt).getTime() > new Date(latest.updatedAt).getTime() ? item : latest,
  );
}

/** Clears in-memory project editor caches (session YAML, parsed snapshots, lint badge). */
@Injectable({ providedIn: 'root' })
export class ProjectClientStateService {
  private readonly specSession = inject(ProjectSpecSessionService);
  private readonly workspaceStore = inject(ProjectWorkspaceStore);
  private readonly lintBadge = inject(ProjectLintBadgeService);
  private resumeSyncGeneration = 0;

  private readonly resumeProjectSig = signal<Project | null>(null);
  readonly resumeProject = this.resumeProjectSig.asReadonly();

  /** Apply the latest project list as the resume pointer (invalidates in-flight list fetches). */
  syncResumeFromProjects(items: readonly Project[]): void {
    this.resumeSyncGeneration += 1;
    this.resumeProjectSig.set(pickMostRecentlyUpdatedProject(items));
  }

  rememberResume(project: Project): void {
    this.resumeSyncGeneration += 1;
    this.resumeProjectSig.set(project);
  }

  refreshResumeFromList(list$: Observable<{ items: Project[] }>): void {
    const generation = ++this.resumeSyncGeneration;
    list$.subscribe({
      next: (response) => {
        if (generation !== this.resumeSyncGeneration) {
          return;
        }
        this.resumeProjectSig.set(pickMostRecentlyUpdatedProject(response.items));
      },
      error: () => {
        if (generation !== this.resumeSyncGeneration) {
          return;
        }
        this.resumeProjectSig.set(null);
      },
    });
  }

  /**
   * Drop editor caches. When `projectId` is omitted (logout / workspace switch),
   * every project cache is cleared. Matching resume pointer is cleared immediately
   * so "Return to current project" cannot open a deleted spec from memory.
   */
  clear(projectId?: string): void {
    this.resumeSyncGeneration += 1;
    this.specSession.clear(projectId);
    this.workspaceStore.clear(projectId);
    this.lintBadge.clear();
    if (!projectId || this.resumeProjectSig()?.id === projectId) {
      this.resumeProjectSig.set(null);
    }
  }
}
