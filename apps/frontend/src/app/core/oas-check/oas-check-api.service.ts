import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CheckOasResponseSchema } from '@apiora/contracts';
import { map, Observable } from 'rxjs';

import type { CheckOasRequest, CheckOasResponse } from '@apiora/contracts';
import { API_BASE_URL } from '../config/api-url';

@Injectable({ providedIn: 'root' })
export class OasCheckApiService {
  private readonly http = inject(HttpClient);

  check(body: CheckOasRequest): Observable<CheckOasResponse> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/oas/check`, body)
      .pipe(map((res) => parseCheckOasResponse(res)));
  }
}

/**
 * Avoid Zod-walking every problem on large Spectral payloads — that freezes the UI thread.
 * Fall back to the schema for unexpected shapes.
 */
export const parseCheckOasResponse = (res: unknown): CheckOasResponse => {
  if (isCheckOasResponse(res)) {
    return {
      ...res,
      problemsTruncated: res.problemsTruncated === true,
    };
  }
  return CheckOasResponseSchema.parse(res);
};

const isCheckOasResponse = (res: unknown): res is CheckOasResponse => {
  if (!res || typeof res !== 'object') {
    return false;
  }
  const candidate = res as Partial<CheckOasResponse>;
  if (
    typeof candidate.ok !== 'boolean' ||
    candidate.summary == null ||
    typeof candidate.summary !== 'object' ||
    !Array.isArray(candidate.problems)
  ) {
    return false;
  }
  if (
    candidate.problemsTruncated != null &&
    typeof candidate.problemsTruncated !== 'boolean'
  ) {
    return false;
  }
  return true;
};
