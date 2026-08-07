import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { AuthResponseSchema } from '@apiora/contracts';
import { Observable, map, tap } from 'rxjs';

import { API_BASE_URL } from '../../config/api-url';
import { ProjectClientStateService } from '../../../features/projects/services/project-client-state.service';
import { AUTH_TOKEN_STORAGE_KEY } from '../utils/auth-storage';

import type { AuthResponse, LoginAuthRequest } from '@apiora/contracts';

export type WorkspaceLoginRequest = LoginAuthRequest;
export type { AuthResponse };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly projectClientState = inject(ProjectClientStateService);

  private readonly tokenSig = signal<string | null>(this.readStoredToken());

  readonly token = this.tokenSig.asReadonly();
  readonly isAuthenticated = computed(() => this.tokenSig() !== null);

  login(credentials: WorkspaceLoginRequest): Observable<AuthResponse> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/auth/login`, credentials)
      .pipe(
        map((response) => AuthResponseSchema.parse(response)),
        tap((response) => {
          // Drop previous workspace editor caches before adopting the new token.
          this.projectClientState.clear();
          this.setToken(response.token);
        }),
      );
  }

  logout(): void {
    this.projectClientState.clear();
    this.setToken(null);
    this.toast.show('Signed out successfully.', { variant: 'success' });
    void this.router.navigate(['/']);
  }

  private setToken(token: string | null): void {
    this.tokenSig.set(token);
    if (token) {
      sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      return;
    }
    sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  }

  private readStoredToken(): string | null {
    return sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  }
}
