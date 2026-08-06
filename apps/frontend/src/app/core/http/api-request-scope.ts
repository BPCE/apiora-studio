import { API_BASE_URL } from '../config/api-url';

/** Platform admin login (no Bearer token). */
export function isAdminAuthLoginUrl(url: string): boolean {
  return url.includes(`${API_BASE_URL}/admin/auth/login`);
}

/** Workspace member login (no Bearer token). */
export function isWorkspaceAuthLoginUrl(url: string): boolean {
  return (
    url.includes(`${API_BASE_URL}/auth/login`) && !url.includes('/admin/')
  );
}

/** Routes that require a platform admin JWT (`role: admin`). */
export function isAdminProtectedApiUrl(url: string): boolean {
  if (!url.startsWith(API_BASE_URL)) {
    return false;
  }
  if (isAdminAuthLoginUrl(url)) {
    return false;
  }

  return (
    url.includes(`${API_BASE_URL}/admin/`) ||
    url.startsWith(`${API_BASE_URL}/workspaces`)
  );
}
