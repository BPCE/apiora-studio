import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { isAdminProtectedApiUrl } from '../../http/api-request-scope';
import { AdminAuthService } from '../services/admin-auth.service';

export const adminAuthInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isAdminProtectedApiUrl(req.url)) {
    return next(req);
  }

  const token = inject(AdminAuthService).token();
  if (!token) {
    return next(req);
  }

  return next(
    req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    }),
  );
};
