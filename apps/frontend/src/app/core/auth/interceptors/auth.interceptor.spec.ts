import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../../config/api-url';
import { AuthService } from '../services/auth.service';
import { AUTH_TOKEN_STORAGE_KEY } from '../utils/auth-storage';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([authInterceptor])),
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

  it('forwards requests unchanged when there is no token', () => {
    http.get('/protected').subscribe();

    const req = httpMock.expectOne('/protected');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('does not attach workspace token on admin-protected routes', () => {
    sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, 'workspace-jwt');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);

    http.get(`${API_BASE_URL}/workspaces`).subscribe();

    const req = httpMock.expectOne(`${API_BASE_URL}/workspaces`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ items: [] });
  });

  it('adds a Bearer header when a token is present', () => {
    sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, 'header-jwt');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    expect(TestBed.inject(AuthService).token()).toBe('header-jwt');

    http.get('/protected').subscribe();

    const req = httpMock.expectOne('/protected');
    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer header-jwt',
    );
    req.flush({});
  });
});
