import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import {
  InfoExtensionSchema,
  ListInfoExtensionsResponseSchema,
} from '@apiora/contracts';
import { map, Observable } from 'rxjs';

import type {
  CreateInfoExtensionRequest,
  InfoExtension,
  ListInfoExtensionsResponse,
  UpdateInfoExtensionRequest,
} from '@apiora/contracts';
import { API_BASE_URL } from '../config/api-url';

@Injectable({ providedIn: 'root' })
export class InfoExtensionsApiService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  list(): Observable<ListInfoExtensionsResponse> {
    return this.http
      .get<unknown>(this.listUrl())
      .pipe(map((res) => ListInfoExtensionsResponseSchema.parse(res)));
  }

  create(body: CreateInfoExtensionRequest): Observable<InfoExtension> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/admin/info-extensions`, body)
      .pipe(map((res) => InfoExtensionSchema.parse(res)));
  }

  update(id: string, body: UpdateInfoExtensionRequest): Observable<InfoExtension> {
    return this.http
      .patch<unknown>(`${API_BASE_URL}/admin/info-extensions/${id}`, body)
      .pipe(map((res) => InfoExtensionSchema.parse(res)));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/admin/info-extensions/${id}`);
  }

  private listUrl(): string {
    return this.router.url.startsWith('/admin')
      ? `${API_BASE_URL}/admin/info-extensions`
      : `${API_BASE_URL}/info-extensions`;
  }
}
