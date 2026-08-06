import { Routes } from '@angular/router';

import { authGuard } from '../../core/auth/guards/auth.guard';

export const workspaceRoutes: Routes = [
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/workspace.page').then((m) => m.WorkspacePage),
  },
  {
    path: 'projects',
    loadChildren: () => import('../projects/projects.routes').then((m) => m.projectsRoutes),
  },
];
