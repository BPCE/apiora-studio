import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../../config/api-url';
import { AdminAuthService } from '../services/admin-auth.service';
import { ADMIN_AUTH_TOKEN_STORAGE_KEY } from '../utils/admin-auth-storage';
import { adminAuthInterceptor } from './admin-auth.interceptor';

function adminJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256' }));
  const payload = btoa(JSON.stringify({ role: 'admin', sub: 'admin@apiora.studio' }));
  return `${header}.${payload}.sig`;
}

describe('adminAuthInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([adminAuthInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('does not attach a token to workspace project routes', () => {
    http.get(`${API_BASE_URL}/projects`).subscribe();

    const req = httpMock.expectOne(`${API_BASE_URL}/projects`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ items: [] });
  });

  it('adds Bearer token on admin-protected workspace API routes', () => {
    sessionStorage.setItem(ADMIN_AUTH_TOKEN_STORAGE_KEY, adminJwt());
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([adminAuthInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    expect(TestBed.inject(AdminAuthService).token()).toBeTruthy();

    http.get(`${API_BASE_URL}/workspaces`).subscribe();

    const req = httpMock.expectOne(`${API_BASE_URL}/workspaces`);
    expect(req.request.headers.get('Authorization')).toMatch(/^Bearer /);
    req.flush({ items: [], page: 1, limit: 20, hasNext: false });
  });
});
