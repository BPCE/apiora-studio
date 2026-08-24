import { Routes } from '@angular/router';

import { authGuard } from '../../core/auth/guards/auth.guard';

export const oasToolsRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'diff',
  },
  {
    path: 'diff',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/oas-diff/oas-diff.page').then((m) => m.OasDiffPage),
  },
  {
    path: 'check',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/oas-check/oas-check.page').then((m) => m.OasCheckPage),
  },
  {
    path: 'edit',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/oas-edit/oas-edit.page').then((m) => m.OasEditPage),
  },
];
