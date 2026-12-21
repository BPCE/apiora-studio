import { inject } from '@angular/core';
import type { CanDeactivateFn, Routes } from '@angular/router';

import { modelingUnsavedChangesGuard } from './guards/modeling-unsaved-changes.guard';
import { ProjectSpecSessionService } from './services/project-spec-session.service';
import { confirmOversizedDraftExit } from './utils/project-spec-persist.host';
import { authGuard } from '../../core/auth/guards/auth.guard';
import { workspaceImportInProgressGuard } from '../workspace/guards/workspace-import-in-progress.guard';

const oversizedDraftGuard: CanDeactivateFn<unknown> = (_, route) => {
  const id = route.paramMap.get('projectId');
  if (!id || !inject(ProjectSpecSessionService).hasOversizedDraft(id)) return true;
  return confirmOversizedDraftExit();
};

export const projectsRoutes: Routes = [
  {
    path: '',
    canActivate: [authGuard],
    canDeactivate: [workspaceImportInProgressGuard],
    loadComponent: () =>
      import('./pages/projects-list/projects-list.page').then((m) => m.ProjectsListPage),
  },
  {
    path: ':projectId/info',
    canDeactivate: [oversizedDraftGuard],
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/project-info/project-info.page').then((m) => m.ProjectInfoPage),
  },
  {
    path: ':projectId/needs',
    canDeactivate: [oversizedDraftGuard],
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/project-needs/project-needs.page').then((m) => m.ProjectNeedsPage),
  },
  {
    path: ':projectId/paths',
    canActivate: [authGuard],
    canDeactivate: [modelingUnsavedChangesGuard],
    loadComponent: () =>
      import('./pages/project-paths/project-paths.page').then((m) => m.ProjectPathsPage),
  },
  {
    path: ':projectId/modeling',
    canActivate: [authGuard],
    canDeactivate: [modelingUnsavedChangesGuard],
    loadComponent: () =>
      import('./pages/project-modeling/project-modeling.page').then((m) => m.ProjectModelingPage),
  },
  {
    path: ':projectId/security',
    canDeactivate: [oversizedDraftGuard],
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/project-security/project-security.page').then((m) => m.ProjectSecurityPage),
  },
  {
    path: ':projectId/endpoints',
    canDeactivate: [oversizedDraftGuard],
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/project-endpoints/project-endpoints.page').then(
        (m) => m.ProjectEndpointsPage,
      ),
  },
];
