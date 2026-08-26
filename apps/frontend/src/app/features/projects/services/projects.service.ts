import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  ListProjectsResponseSchema,
  ProjectLintResponseSchema,
  ProjectSchema,
  ProjectSpecResponseSchema,
} from '@apiora/contracts';
import { map, Observable } from 'rxjs';

import type {
  CreateProjectRequest,
  ImportProjectRequest,
  ListProjectsResponse,
  Project,
  ProjectLintResponse,
  ProjectSpecResponse,
  UpdateProjectRequest,
} from '@apiora/contracts';
import { API_BASE_URL } from '../../../core/config/api-url';

@Injectable({ providedIn: 'root' })
export class ProjectsService {
  private readonly http = inject(HttpClient);

  list(page = 1, limit = 100): Observable<ListProjectsResponse> {
    const params = new HttpParams().set('page', String(page)).set('limit', String(limit));

    return this.http
      .get<unknown>(`${API_BASE_URL}/projects`, { params })
      .pipe(map((res) => ListProjectsResponseSchema.parse(res)));
  }

  create(body: CreateProjectRequest): Observable<Project> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/projects`, body)
      .pipe(map((res) => ProjectSchema.parse(res)));
  }

  importProject(body: ImportProjectRequest): Observable<Project> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/projects/import`, body)
      .pipe(map((res) => ProjectSchema.parse(res)));
  }

  get(projectId: string): Observable<Project> {
    return this.http
      .get<unknown>(`${API_BASE_URL}/projects/${projectId}`)
      .pipe(map((res) => ProjectSchema.parse(res)));
  }

  getSpec(projectId: string, format: 'yaml' | 'json' = 'yaml'): Observable<ProjectSpecResponse> {
    const params = new HttpParams().set('format', format);

    return this.http
      .get<unknown>(`${API_BASE_URL}/projects/${projectId}/spec`, { params })
      .pipe(map((res) => ProjectSpecResponseSchema.parse(res)));
  }

  saveSpec(projectId: string, content: string): Observable<ProjectSpecResponse> {
    return this.http
      .put<unknown>(`${API_BASE_URL}/projects/${projectId}/spec`, { content })
      .pipe(map((res) => ProjectSpecResponseSchema.parse(res)));
  }

  getLint(projectId: string): Observable<ProjectLintResponse> {
    return this.http
      .get<unknown>(`${API_BASE_URL}/projects/${projectId}/lint`)
      .pipe(map((res) => ProjectLintResponseSchema.parse(res)));
  }

  update(projectId: string, body: UpdateProjectRequest): Observable<Project> {
    return this.http
      .patch<unknown>(`${API_BASE_URL}/projects/${projectId}`, body)
      .pipe(map((res) => ProjectSchema.parse(res)));
  }

  delete(projectId: string): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/projects/${projectId}`);
  }
}
