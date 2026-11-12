import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  ListRulesetsResponseSchema,
  RulesetDetailSchema,
  RulesetSchema,
  RulesetVersionSchema,
} from '@apiora/contracts';
import { map, Observable } from 'rxjs';

import type {
  CreateRulesetRequest,
  ListRulesetsResponse,
  RulesetDetail,
  RulesetVersion,
  UpdateRulesetRequest,
} from '@apiora/contracts';
import { API_BASE_URL } from '../config/api-url';

@Injectable({ providedIn: 'root' })
export class RulesetsApiService {
  private readonly http = inject(HttpClient);

  listAdmin(): Observable<ListRulesetsResponse> {
    return this.http
      .get<unknown>(`${API_BASE_URL}/admin/rulesets`)
      .pipe(map((res) => ListRulesetsResponseSchema.parse(res)));
  }

  getAdmin(id: string): Observable<RulesetDetail> {
    return this.http
      .get<unknown>(`${API_BASE_URL}/admin/rulesets/${id}`)
      .pipe(map((res) => RulesetDetailSchema.parse(res)));
  }

  create(body: CreateRulesetRequest): Observable<RulesetDetail> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/admin/rulesets`, body)
      .pipe(map((res) => RulesetDetailSchema.parse(res)));
  }

  update(id: string, body: UpdateRulesetRequest): Observable<RulesetDetail> {
    return this.http
      .patch<unknown>(`${API_BASE_URL}/admin/rulesets/${id}`, body)
      .pipe(map((res) => RulesetDetailSchema.parse(res)));
  }

  sync(id: string, body: { gitToken?: string } = {}): Observable<RulesetVersion> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/admin/rulesets/${id}/sync`, body)
      .pipe(map((res) => RulesetVersionSchema.parse(res)));
  }

  versions(id: string): Observable<RulesetVersion[]> {
    return this.http
      .get<unknown[]>(`${API_BASE_URL}/admin/rulesets/${id}/versions`)
      .pipe(map((rows) => rows.map((row) => RulesetVersionSchema.parse(row))));
  }

  promote(id: string, versionId: string): Observable<{ promotionId: string }> {
    return this.http.post<{ promotionId: string }>(
      `${API_BASE_URL}/admin/rulesets/${id}/promotions`,
      { versionId },
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/admin/rulesets/${id}`);
  }

  /** Workspace catalogue (metadata only) — used by MR3 picker. */
  listWorkspace(): Observable<ListRulesetsResponse> {
    return this.http
      .get<unknown>(`${API_BASE_URL}/rulesets`)
      .pipe(map((res) => ListRulesetsResponseSchema.parse(res)));
  }

  /** Parse helper kept for callers that only need RulesetSchema fields. */
  static asRuleset(detail: RulesetDetail) {
    return RulesetSchema.parse(detail);
  }
}
