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
import { AUTH_TOKEN_STORAGE_KEY } from '../utils/auth-storage';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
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

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    navigate.mockClear();
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('restores token from sessionStorage on construction', () => {
    sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, 'stored-jwt');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });

    const restored = TestBed.inject(AuthService);
    expect(restored.token()).toBe('stored-jwt');
    expect(restored.isAuthenticated()).toBe(true);
  });

  it('login persists token and updates authentication state', () => {
    service.login({ email: 'user@test.com', password: 'secret' }).subscribe();

    const req = httpMock.expectOne(`${API_BASE_URL}/auth/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      email: 'user@test.com',
      password: 'secret',
    });
    req.flush({ token: 'fresh-jwt' });

    expect(service.token()).toBe('fresh-jwt');
    expect(service.isAuthenticated()).toBe(true);
    expect(sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBe('fresh-jwt');
  });

  it('logout clears token and navigates to landing', () => {
    sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, 'to-clear');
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
    const authed = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);

    authed.logout();

    expect(authed.token()).toBeNull();
    expect(authed.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/']);
    expect(toastShow).toHaveBeenCalledWith('Signed out successfully.', {
      variant: 'success',
    });
  });
});
