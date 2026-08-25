import { Routes } from '@angular/router';

import { authGuard } from '../../core/auth/guards/auth.guard';
import { workspaceImportInProgressGuard } from './guards/workspace-import-in-progress.guard';

export const workspaceRoutes: Routes = [
  {
    path: '',
    canActivate: [authGuard],
    canDeactivate: [workspaceImportInProgressGuard],
    loadComponent: () => import('./pages/workspace.page').then((m) => m.WorkspacePage),
  },
  {
    path: 'projects',
    loadChildren: () => import('../projects/projects.routes').then((m) => m.projectsRoutes),
  },
  {
    path: 'oas',
    loadChildren: () => import('../oas-tools/oas-tools.routes').then((m) => m.oasToolsRoutes),
  },
  {
    path: 'guidelines',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/workspace-guidelines/workspace-guidelines.page').then(
        (m) => m.WorkspaceGuidelinesPage,
      ),
  },
  {
    path: 'linter',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/workspace-linter/workspace-linter.page').then((m) => m.WorkspaceLinterPage),
  },
];
