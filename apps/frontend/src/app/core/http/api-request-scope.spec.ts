import { API_BASE_URL } from '../config/api-url';
import {
  isAdminAuthLoginUrl,
  isAdminProtectedApiUrl,
  isWorkspaceAuthLoginUrl,
} from './api-request-scope';

describe('api-request-scope', () => {
  it('detects admin login URL', () => {
    expect(isAdminAuthLoginUrl(`${API_BASE_URL}/admin/auth/login`)).toBe(true);
    expect(isAdminProtectedApiUrl(`${API_BASE_URL}/admin/auth/login`)).toBe(false);
  });

  it('detects workspace login URL', () => {
    expect(isWorkspaceAuthLoginUrl(`${API_BASE_URL}/auth/login`)).toBe(true);
  });

  it('treats workspaces list as admin-protected', () => {
    expect(isAdminProtectedApiUrl(`${API_BASE_URL}/workspaces`)).toBe(true);
    expect(isAdminProtectedApiUrl(`${API_BASE_URL}/workspaces?page=1`)).toBe(true);
  });

  it('does not treat projects as admin-protected', () => {
    expect(isAdminProtectedApiUrl(`${API_BASE_URL}/projects`)).toBe(false);
  });

  it('treats admin guidelines as admin-protected and workspace guidelines as not', () => {
    expect(isAdminProtectedApiUrl(`${API_BASE_URL}/admin/guidelines`)).toBe(true);
    expect(isAdminProtectedApiUrl(`${API_BASE_URL}/guidelines`)).toBe(false);
  });
});
