import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { vi } from 'vitest';

import { API_BASE_URL } from '../../config/api-url';
import { ADMIN_AUTH_TOKEN_STORAGE_KEY } from '../utils/admin-auth-storage';
import { AdminAuthService } from './admin-auth.service';

/** Minimal JWT-shaped token with role admin (payload is not verified in tests). */
function adminJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({ role: 'admin', email: 'admin@apiora.studio', sub: 'admin@apiora.studio' }),
  );
  return `${header}.${payload}.signature`;
}

describe('AdminAuthService', () => {
  let service: AdminAuthService;
  let httpMock: HttpTestingController;
  const navigate = vi.fn().mockResolvedValue(true);
  const toastShow = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    toastShow.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    });

    service = TestBed.inject(AdminAuthService);
    httpMock = TestBed.inject(HttpTestingController);
    navigate.mockClear();
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('restores an admin token from sessionStorage', () => {
    const token = adminJwt();
    sessionStorage.setItem(ADMIN_AUTH_TOKEN_STORAGE_KEY, token);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });

    const restored = TestBed.inject(AdminAuthService);
    expect(restored.token()).toBe(token);
    expect(restored.isAuthenticated()).toBe(true);
    expect(restored.email()).toBe('admin@apiora.studio');
  });

  it('discards a workspace token stored under the admin key', () => {
    const header = btoa(JSON.stringify({ alg: 'HS256' }));
    const payload = btoa(JSON.stringify({ role: 'workspace', sub: 'ws-id' }));
    sessionStorage.setItem(
      ADMIN_AUTH_TOKEN_STORAGE_KEY,
      `${header}.${payload}.sig`,
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });

    const restored = TestBed.inject(AdminAuthService);
    expect(restored.token()).toBeNull();
    expect(sessionStorage.getItem(ADMIN_AUTH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('login persists admin token', () => {
    const token = adminJwt();
    service.login({ email: 'admin@apiora.studio', password: 'secret' }).subscribe();

    const req = httpMock.expectOne(`${API_BASE_URL}/admin/auth/login`);
    expect(req.request.method).toBe('POST');
    req.flush({ token });

    expect(service.token()).toBe(token);
    expect(sessionStorage.getItem(ADMIN_AUTH_TOKEN_STORAGE_KEY)).toBe(token);
  });

  it('logout clears token and navigates to admin login', () => {
    sessionStorage.setItem(ADMIN_AUTH_TOKEN_STORAGE_KEY, adminJwt());
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    });
    const authed = TestBed.inject(AdminAuthService);
    httpMock = TestBed.inject(HttpTestingController);

    authed.logout();

    expect(authed.token()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/admin/login']);
    expect(toastShow).toHaveBeenCalledWith('Signed out successfully.', {
      variant: 'success',
    });
  });
});
