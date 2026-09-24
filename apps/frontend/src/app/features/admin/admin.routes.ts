import { Routes } from '@angular/router';

import { adminAuthGuard } from '../../core/admin-auth/guards/admin-auth.guard';
import { adminGuestGuard } from '../../core/admin-auth/guards/admin-guest.guard';

export const adminRoutes: Routes = [
  {
    path: 'login',
    canActivate: [adminGuestGuard],
    loadComponent: () =>
      import('./pages/admin-login/admin-login.page').then((m) => m.AdminLoginPage),
  },
  {
    path: '',
    canActivate: [adminAuthGuard],
    loadComponent: () =>
      import('./layout/admin-layout.component').then(
        (m) => m.AdminLayoutComponent,
      ),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./pages/admin-dashboard/admin-dashboard.page').then(
            (m) => m.AdminDashboardPage,
          ),
      },
      {
        path: 'workspaces',
        loadComponent: () =>
          import('./pages/admin-workspaces/admin-workspaces.page').then(
            (m) => m.AdminWorkspacesPage,
          ),
      },
      {
        path: 'guidelines',
        loadComponent: () =>
          import('./pages/admin-guidelines/admin-guidelines.page').then(
            (m) => m.AdminGuidelinesPage,
          ),
      },
      {
        path: 'extensions',
        loadComponent: () =>
          import('./pages/admin-info-extensions/admin-info-extensions.page').then(
            (m) => m.AdminInfoExtensionsPage,
          ),
      },
      {
        path: 'rulesets',
        loadComponent: () =>
          import('./pages/admin-rulesets/admin-rulesets.page').then(
            (m) => m.AdminRulesetsPage,
          ),
      },
    ],
  },
];
