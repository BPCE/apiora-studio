import { Routes } from '@angular/router';

import { guestGuard } from '../../core/auth/guards/guest.guard';

export const landingRoutes: Routes = [
  {
    path: '',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./pages/landing.page').then((m) => m.LandingPage),
  },
  {
    path: 'docs',
    loadComponent: () =>
      import('./pages/docs-local/docs-local.page').then((m) => m.DocsLocalPage),
  },
];
