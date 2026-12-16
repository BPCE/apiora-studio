import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { RulesetDetail } from '@apiora/contracts';
import { API_BASE_URL } from '../config/api-url';
import { RulesetsApiService } from './rulesets-api.service';

const detail: RulesetDetail = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  name: 'Private rules',
  slug: 'private-rules',
  description: '',
  source: 'uploaded',
  isPlatformDefault: false,
  git: {
    repoUrl: 'https://git.example.com/org/rules.git',
    ref: 'main',
    entryPath: '.spectral.yml',
    commitSha: 'abc123',
    syncedAt: '2026-09-07T10:00:00.000Z',
  },
  content: 'rules: {}\n',
  createdAt: '2026-09-07T10:00:00.000Z',
  updatedAt: '2026-09-07T10:00:00.000Z',
};

describe('RulesetsApiService', () => {
  let service: RulesetsApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(RulesetsApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('sends a private token only in the create request body', () => {
    service
      .create({
        name: 'Private rules',
        repoUrl: 'https://git.example.com/org/rules.git',
        gitToken: 'read-token',
      })
      .subscribe((response) => {
        expect(response).toEqual(detail);
        expect(response).not.toHaveProperty('gitToken');
      });

    const request = httpMock.expectOne(`${API_BASE_URL}/admin/rulesets`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.gitToken).toBe('read-token');
    request.flush({ ...detail, gitToken: 'must-be-stripped' });
  });

  it('sends an ephemeral token in the sync request body', () => {
    service.sync(detail.id, { gitToken: 'read-token' }).subscribe();

    const request = httpMock.expectOne(`${API_BASE_URL}/admin/rulesets/${detail.id}/sync`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ gitToken: 'read-token' });
    request.flush({
      id: detail.id,
      rulesetId: detail.id,
      bundleHash: 'a'.repeat(64),
      commitSha: null,
    });
  });

  it('reads versions and explicitly promotes the chosen candidate', () => {
    const version = {
      id: detail.id,
      rulesetId: detail.id,
      bundleHash: 'a'.repeat(64),
      commitSha: null,
    };
    service.versions(detail.id).subscribe((rows) => expect(rows).toEqual([version]));
    httpMock.expectOne(`${API_BASE_URL}/admin/rulesets/${detail.id}/versions`).flush([version]);
    service.promote(detail.id, version.id).subscribe();
    const promote = httpMock.expectOne(`${API_BASE_URL}/admin/rulesets/${detail.id}/promotions`);
    expect(promote.request.body).toEqual({ versionId: version.id });
    promote.flush({ promotionId: detail.id });
  });
});
