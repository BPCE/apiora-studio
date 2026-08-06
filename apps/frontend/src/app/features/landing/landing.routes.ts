import { Routes } from '@angular/router';

import { guestGuard } from '../../core/auth/guards/guest.guard';

export const landingRoutes: Routes = [
  {
    path: '',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./pages/landing.page').then((m) => m.LandingPage),
  },
];
