import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CheckOasResponseSchema, CheckOasTicketSchema } from '@apiora/contracts';
import { map, Observable, exhaustMap, switchMap, timer, takeWhile, filter, timeout } from 'rxjs';

import type { CheckOasRequest, CheckOasResponse } from '@apiora/contracts';
import { API_BASE_URL } from '../config/api-url';

@Injectable({ providedIn: 'root' })
export class OasCheckApiService {
  private readonly http = inject(HttpClient);

  check(body: CheckOasRequest): Observable<CheckOasResponse> {
    return this.http
      .post<unknown>(`${API_BASE_URL}/oas/check`, {
        ...body,
        requestId: body.requestId ?? crypto.randomUUID(),
      })
      .pipe(
        map((res) => CheckOasTicketSchema.parse(res)),
        switchMap((ticket) =>
          timer(0, 1000).pipe(
            exhaustMap(() => this.http.get<unknown>(`${API_BASE_URL}/oas/check/${ticket.jobId}`)),
          ),
        ),
        map((res) => CheckOasTicketSchema.parse(res)),
        takeWhile((ticket) => ticket.status === 'queued' || ticket.status === 'running', true),
        filter((ticket) => ticket.status !== 'queued' && ticket.status !== 'running'),
        map((ticket) => {
          if (ticket.status !== 'succeeded' || ticket.quality !== 'complete' || !ticket.result)
            throw new Error(`OpenAPI analysis ${ticket.status}`);

          return parseCheckOasResponse(ticket.result);
        }),
        timeout({ first: 120000 }),
      );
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

  if (candidate.problemsTruncated != null && typeof candidate.problemsTruncated !== 'boolean') {
    return false;
  }

  return true;
};
