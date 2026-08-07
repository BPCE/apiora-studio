import { Injectable, inject } from '@angular/core';

import { ProjectLintBadgeService } from './project-lint-badge.service';
import { ProjectSpecSessionService } from './project-spec-session.service';
import { ProjectWorkspaceStore } from './project-workspace.store';

/** Clears in-memory project editor caches (session YAML, parsed snapshots, lint badge). */
@Injectable({ providedIn: 'root' })
export class ProjectClientStateService {
  private readonly specSession = inject(ProjectSpecSessionService);
  private readonly workspaceStore = inject(ProjectWorkspaceStore);
  private readonly lintBadge = inject(ProjectLintBadgeService);

  clear(): void {
    this.specSession.clear();
    this.workspaceStore.clear();
    this.lintBadge.clear();
  }
}
