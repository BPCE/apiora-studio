import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  isOpenApiStudioContentTooLarge,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
  ListProjectsResponseSchema,
  ProjectLintResponseSchema,
  ProjectLintDiagnosticsResponseSchema,
  ProjectSchema,
  ProjectSpecResponseSchema,
} from '@apiora/contracts';
import { catchError, defer, map, Observable, retry, switchMap, tap, throwError, timer } from 'rxjs';

import type {
  CreateProjectRequest,
  ImportProjectRequest,
  ListProjectsResponse,
  Project,
  ProjectLintResponse,
  ProjectLintDiagnosticsQuery,
  ProjectLintDiagnosticsResponse,
  ProjectSpecResponse,
  UpdateProjectRequest,
} from '@apiora/contracts';
import { ProjectSpecSessionService } from './project-spec-session.service';
import { API_BASE_URL } from '../../../core/config/api-url';
import {
  isProjectIdentityConflictError,
  isRulesetVersionUnavailableError,
} from '../utils/resolve-project-create-error.util';

@Injectable({ providedIn: 'root' })
export class ProjectsService {
  private readonly session = inject(ProjectSpecSessionService);
  private readonly http = inject(HttpClient);
  private readonly specWrites = new Map<
    string,
    {
      etag?: string;
      conflict?: boolean;
      pending?: { content: string; saveRequestId: string; etag: string };
    }
  >();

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

    return this.http.get<unknown>(`${API_BASE_URL}/projects/${projectId}/spec`, { params }).pipe(
      map((res) => ProjectSpecResponseSchema.parse(res)),
      tap((spec) => {
        this.specWrites.set(projectId, { etag: spec.etag });
        this.session.rememberServerSpec(projectId, spec);
      }),
    );
  }

  saveSpec(projectId: string, content: string): Observable<ProjectSpecResponse> {
    return defer(() => {
      if (isOpenApiStudioContentTooLarge(content)) {
        return throwError(() => new Error(OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE));
      }
      const state = this.specWrites.get(projectId);

      if (state?.conflict) return throwError(() => ({ status: 412 }));

      // Resolve an unacknowledged save before sending newer edits. Never fetch/merge a newer YAML.
      if (state?.pending && state.pending.content !== content) {
        return this.saveSpec(projectId, state.pending.content).pipe(
          switchMap(() => this.saveSpec(projectId, content)),
        );
      }

      const pending = state?.etag
        ? (state.pending ?? { content, saveRequestId: crypto.randomUUID(), etag: state.etag })
        : undefined;

      if (state && pending) state.pending = pending;

      return this.http
        .put<unknown>(
          `${API_BASE_URL}/projects/${projectId}/spec`,
          { content, ...(pending ? { saveRequestId: pending.saveRequestId } : {}) },
          { headers: pending ? { 'If-Match': pending.etag } : {} },
        )
        .pipe(
          retry({
            count: 1,
            delay: (error: { status?: number }) =>
              error.status === 0 || (error.status ?? 0) >= 500
                ? timer(100)
                : throwError(() => error),
          }),
          map((res) => ProjectSpecResponseSchema.parse(res)),
          tap((spec) => {
            if (state && this.specWrites.get(projectId) !== state) return;
            this.specWrites.set(projectId, { etag: spec.etag });
            this.session.rememberServerSpec(projectId, spec);
          }),
          catchError((error: unknown) => {
            const httpError = error as { status?: number };

            if (state && state.pending === pending && httpError?.status === 400)
              state.pending = undefined;
            if (state && httpError?.status === 412) state.conflict = true;

            // These explicit refusals did not commit. Keep uncertain network failures replayable.
            if (
              state &&
              httpError?.status === 409 &&
              (isProjectIdentityConflictError(error) || isRulesetVersionUnavailableError(error))
            )
              state.pending = undefined;

            return throwError(() => error);
          }),
        );
    });
  }

  getLint(projectId: string): Observable<ProjectLintResponse> {
    return this.http
      .get<unknown>(`${API_BASE_URL}/projects/${projectId}/lint`)
      .pipe(map((res) => ProjectLintResponseSchema.parse(res)));
  }

  getLintDiagnostics(
    projectId: string,
    query: ProjectLintDiagnosticsQuery,
  ): Observable<ProjectLintDiagnosticsResponse> {
    return this.http
      .get<unknown>(`${API_BASE_URL}/projects/${projectId}/lint/diagnostics`, {
        params: {
          publicationId: query.publicationId,
          limit: query.limit,
          ...(query.severity ? { severity: query.severity } : {}),
          ...(query.cursor ? { cursor: query.cursor } : {}),
        },
      })
      .pipe(map((response) => ProjectLintDiagnosticsResponseSchema.parse(response)));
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
