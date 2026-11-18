import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { API_BASE_URL } from '../config/api-url';
import { OasCheckApiService } from './oas-check-api.service';

const jobId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
const ticket = {
  jobId,
  status: 'queued',
  quality: null,
  expiresAt: '2026-12-01T00:00:00.000Z',
  result: null,
};
const result = {
  ok: true,
  summary: { error: 0, warn: 0, info: 0 },
  rulesetId: null,
  problems: [],
  problemsTruncated: false,
};

describe('OasCheckApiService asynchronous checks', () => {
  let service: OasCheckApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(OasCheckApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('polls the ticket until a complete result without cancelling slow requests', () => {
    const next = vi.fn();
    service.check({ content: 'openapi: 3.0.3' }).subscribe(next);
    const post = http.expectOne(`${API_BASE_URL}/oas/check`);
    expect(post.request.body.requestId).toBeTruthy();
    post.flush(ticket);
    vi.advanceTimersByTime(0);
    const first = http.expectOne(`${API_BASE_URL}/oas/check/${jobId}`);
    vi.advanceTimersByTime(2000);
    expect(first.cancelled).toBe(false);
    http.expectNone(`${API_BASE_URL}/oas/check/${jobId}`);
    first.flush({ ...ticket, status: 'running' });
    expect(next).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    http
      .expectOne(`${API_BASE_URL}/oas/check/${jobId}`)
      .flush({ ...ticket, status: 'succeeded', quality: 'complete', result });
    expect(next).toHaveBeenCalledWith(result);
    vi.advanceTimersByTime(1000);
    http.expectNone(`${API_BASE_URL}/oas/check/${jobId}`);
  });

  it('does not present a degraded result as complete', () => {
    const next = vi.fn();
    const error = vi.fn();
    service.check({ content: 'openapi: 3.0.3' }).subscribe({ next, error });
    http.expectOne(`${API_BASE_URL}/oas/check`).flush(ticket);
    vi.advanceTimersByTime(0);
    http
      .expectOne(`${API_BASE_URL}/oas/check/${jobId}`)
      .flush({ ...ticket, status: 'degraded', quality: 'degraded', result });
    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledOnce();
  });
});
