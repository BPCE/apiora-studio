import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { GuidelineSchema, ListGuidelinesResponseSchema } from '@apiora/contracts';
import { map, Observable } from 'rxjs';

import type {
  CreateGuidelineRequest,
  Guideline,
  ListGuidelinesResponse,
  ReorderGuidelinesRequest,
  UpdateGuidelineRequest,
} from '@apiora/contracts';
import { API_BASE_URL } from '../config/api-url';

@Injectable({ providedIn: 'root' })
export class GuidelinesApiService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  list(): Observable<ListGuidelinesResponse> {
    return this.http
      .get<unknown>(this.listUrl())
      .pipe(map((res) => ListGuidelinesResponseSchema.parse(res)));
  }

  create(body: CreateGuidelineRequest): Observable<Guideline> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/admin/guidelines`, body)
      .pipe(map((res) => GuidelineSchema.parse(res)));
  }

  update(id: string, body: UpdateGuidelineRequest): Observable<Guideline> {
    return this.http
      .patch<unknown>(`${API_BASE_URL}/admin/guidelines/${id}`, body)
      .pipe(map((res) => GuidelineSchema.parse(res)));
  }

  reorder(body: ReorderGuidelinesRequest): Observable<ListGuidelinesResponse> {
    return this.http
      .put<unknown>(`${API_BASE_URL}/admin/guidelines/reorder`, body)
      .pipe(map((res) => ListGuidelinesResponseSchema.parse(res)));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/admin/guidelines/${id}`);
  }

  private listUrl(): string {
    return this.router.url.startsWith('/admin')
      ? `${API_BASE_URL}/admin/guidelines`
      : `${API_BASE_URL}/guidelines`;
  }
}
