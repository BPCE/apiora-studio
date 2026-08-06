import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AdminAuthService } from '../services/admin-auth.service';

/** Redirect authenticated admins away from the login screen. */
export const adminGuestGuard: CanActivateFn = () => {
  if (!inject(AdminAuthService).isAuthenticated()) {
    return true;
  }

  return inject(Router).createUrlTree(['/admin']);
};
