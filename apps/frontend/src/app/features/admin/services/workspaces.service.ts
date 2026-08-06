import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ListWorkspacesResponseSchema,
  WorkspaceSchema,
} from '@apiora/contracts';
import { map, Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api-url';
import type {
  CreateWorkspaceRequest,
  ListWorkspacesResponse,
  Workspace,
  WorkspaceStatus,
} from '@apiora/contracts';

@Injectable({ providedIn: 'root' })
export class WorkspacesService {
  private readonly http = inject(HttpClient);

  list(page = 1, limit = 20): Observable<ListWorkspacesResponse> {
    const params = new HttpParams()
      .set('page', String(page))
      .set('limit', String(limit));

    return this.http
      .get<unknown>(`${API_BASE_URL}/workspaces`, { params })
      .pipe(map((res) => ListWorkspacesResponseSchema.parse(res)));
  }

  create(body: CreateWorkspaceRequest): Observable<Workspace> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/workspaces`, body)
      .pipe(map((res) => WorkspaceSchema.parse(res)));
  }

  delete(workspaceId: string): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/workspaces/${workspaceId}`);
  }

  resetPassword(workspaceId: string, password: string): Observable<void> {
    return this.http.post<void>(
      `${API_BASE_URL}/workspaces/${workspaceId}/reset-password`,
      { password },
    );
  }

  updateStatus(
    workspaceId: string,
    status: WorkspaceStatus,
  ): Observable<Workspace> {
    return this.http
      .patch<unknown>(`${API_BASE_URL}/workspaces/${workspaceId}/status`, {
        status,
      })
      .pipe(map((res) => WorkspaceSchema.parse(res)));
  }
}
