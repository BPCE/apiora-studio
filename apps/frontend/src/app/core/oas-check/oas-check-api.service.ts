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
      .pipe(map((res) => CheckOasResponseSchema.parse(res)));
  }
}
