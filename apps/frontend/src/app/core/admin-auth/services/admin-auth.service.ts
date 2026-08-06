import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { AdminAuthResponseSchema } from '@apiora/contracts';
import { Observable, map, tap } from 'rxjs';

import { API_BASE_URL } from '../../config/api-url';
import { ADMIN_AUTH_TOKEN_STORAGE_KEY } from '../utils/admin-auth-storage';
import { readJwtEmail, readJwtRole } from '../utils/jwt-role';

import type { AdminAuthResponse, AdminLoginRequest } from '@apiora/contracts';

export type { AdminAuthResponse, AdminLoginRequest };

@Injectable({ providedIn: 'root' })
export class AdminAuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  private readonly tokenSig = signal<string | null>(this.readStoredToken());

  readonly token = this.tokenSig.asReadonly();
  readonly isAuthenticated = computed(() => this.tokenSig() !== null);
  readonly email = computed(() => {
    const token = this.tokenSig();
    return token ? readJwtEmail(token) : null;
  });

  login(credentials: AdminLoginRequest): Observable<AdminAuthResponse> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/admin/auth/login`, credentials)
      .pipe(
        map((response) => AdminAuthResponseSchema.parse(response)),
        tap((response) => this.setToken(response.token)),
      );
  }

  logout(): void {
    this.setToken(null);
    this.toast.show('Signed out successfully.', { variant: 'success' });
    void this.router.navigate(['/admin/login']);
  }

  private setToken(token: string | null): void {
    if (token && readJwtRole(token) !== 'admin') {
      token = null;
    }

    this.tokenSig.set(token);
    if (token) {
      sessionStorage.setItem(ADMIN_AUTH_TOKEN_STORAGE_KEY, token);
      return;
    }
    sessionStorage.removeItem(ADMIN_AUTH_TOKEN_STORAGE_KEY);
  }

  private readStoredToken(): string | null {
    const stored = sessionStorage.getItem(ADMIN_AUTH_TOKEN_STORAGE_KEY);
    if (!stored) {
      return null;
    }
    if (readJwtRole(stored) !== 'admin') {
      sessionStorage.removeItem(ADMIN_AUTH_TOKEN_STORAGE_KEY);
      return null;
    }
    return stored;
  }
}
