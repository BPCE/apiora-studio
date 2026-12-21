import type { CanDeactivateFn, Routes } from '@angular/router';

import { authGuard } from '../../core/auth/guards/auth.guard';

const oversizedDraftGuard: CanDeactivateFn<{ hasOversizedDraft(): boolean }> = (page) =>
  !page.hasOversizedDraft() ||
  window.confirm(
    'This oversized draft may be lost. Stay to export the full draft before leaving or reloading. Leave anyway?',
  );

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
    canDeactivate: [oversizedDraftGuard],
    canActivate: [authGuard],
    loadComponent: () => import('./pages/oas-check/oas-check.page').then((m) => m.OasCheckPage),
  },
  {
    path: 'edit',
    canDeactivate: [oversizedDraftGuard],
    canActivate: [authGuard],
    loadComponent: () => import('./pages/oas-edit/oas-edit.page').then((m) => m.OasEditPage),
  },
];
