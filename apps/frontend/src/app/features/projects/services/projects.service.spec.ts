import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { ListProjectsResponse, Project } from '@apiora/contracts';
import { API_BASE_URL } from '../../../core/config/api-url';
import { ProjectsService } from './projects.service';

const sampleProject: Project = {
  id: '11111111-1111-4111-8111-111111111111',
  workspaceId: '22222222-2222-4222-8222-222222222222',
  title: 'Alpha',
  slug: 'alpha',
  description: '',
  projectType: 'rest',
  specFamily: 'openapi',
  specVersion: '3.0.3',
  documentVersion: '1.0.0',
  currentStep: 'info',
  activeRulesetId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('ProjectsService', () => {
  let service: ProjectsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(ProjectsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists projects from the API', () => {
    const response: ListProjectsResponse = {
      items: [sampleProject],
      page: 1,
      limit: 100,
      hasNext: false,
    };

    service.list().subscribe((body) => expect(body).toEqual(response));

    const req = httpMock.expectOne(
      (request) =>
        request.url === `${API_BASE_URL}/projects` &&
        request.params.get('page') === '1' &&
        request.params.get('limit') === '100',
    );
    expect(req.request.method).toBe('GET');
    req.flush(response);
  });

  it('creates a project via POST', () => {
    const project: Project = {
      ...sampleProject,
      id: '33333333-3333-4333-8333-333333333333',
      title: 'Beta',
      slug: 'beta',
    };

    service.create({ title: 'Beta' }).subscribe((body) => expect(body).toEqual(project));

    const req = httpMock.expectOne(`${API_BASE_URL}/projects`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ title: 'Beta' });
    req.flush(project);
  });

  it('imports a project via POST /projects/import', () => {
    const project: Project = {
      ...sampleProject,
      id: '44444444-4444-4444-8444-444444444444',
      title: 'Payments API',
      slug: 'payments-api',
    };
    const body = {
      content: 'openapi: 3.0.3\ninfo:\n  title: Payments API\n  version: 1.0.0\npaths: {}\n',
      title: 'Payments API',
    };

    service.importProject(body).subscribe((res) => expect(res).toEqual(project));

    const req = httpMock.expectOne(`${API_BASE_URL}/projects/import`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush(project);
  });

  it('deletes a project via DELETE', () => {
    service.delete('p1').subscribe((body) => expect(body).toBeNull());

    const req = httpMock.expectOne(`${API_BASE_URL}/projects/p1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });
  const specUrl = `${API_BASE_URL}/projects/${sampleProject.id}/spec`;
  const etag = (revision: number) => `"${sampleProject.id}:${revision}"`;
  const hydrateSpec = () => {
    service.getSpec(sampleProject.id).subscribe();
    httpMock
      .expectOne((req) => req.url === specUrl)
      .flush({ format: 'yaml', content: 'old', specRevision: '0', etag: etag(0) });
  };

  it('takes the acknowledged revision when sending the next queued save', () => {
    hydrateSpec();
    const second = service.saveSpec(sampleProject.id, 'second');
    service.saveSpec(sampleProject.id, 'first').subscribe();
    const first = httpMock.expectOne(specUrl);
    expect(first.request.headers.get('If-Match')).toBe(etag(0));
    expect(first.request.body.saveRequestId).toMatch(/^[0-9a-f-]{36}$/);
    first.flush({ format: 'yaml', content: 'first', specRevision: '1', etag: etag(1) });
    second.subscribe();
    const next = httpMock.expectOne(specUrl);
    expect(next.request.headers.get('If-Match')).toBe(etag(1));
    expect(next.request.body.saveRequestId).not.toBe(first.request.body.saveRequestId);
    next.flush({ format: 'yaml', content: 'second', specRevision: '2', etag: etag(2) });
  });

  it('retries a lost response with exactly the same identity and precondition', async () => {
    hydrateSpec();
    service.saveSpec(sampleProject.id, 'first').subscribe();
    const first = httpMock.expectOne(specUrl);
    const body = first.request.body;
    first.error(new ProgressEvent('error'));
    await new Promise((resolve) => setTimeout(resolve, 150));
    const retried = httpMock.expectOne(specUrl);
    expect(retried.request.body).toEqual(body);
    expect(retried.request.headers.get('If-Match')).toBe(etag(0));
    retried.flush({ format: 'yaml', content: 'first', etag: etag(1), specRevision: '1' });
  });

  it('suspends persistence after 412 without fetching or replacing the draft', () => {
    hydrateSpec();
    let failures = 0;
    service.saveSpec(sampleProject.id, 'draft').subscribe({ error: () => failures++ });
    httpMock.expectOne(specUrl).flush({}, { status: 412, statusText: 'Precondition Failed' });
    service.saveSpec(sampleProject.id, 'newer draft').subscribe({ error: () => failures++ });
    httpMock.expectNone(specUrl);
    expect(failures).toBe(2);
  });

  it.each([
    { code: 'PROJECT_IDENTITY_CONFLICT' },
    { code: 'RULESET_VERSION_UNAVAILABLE' },
    { message: 'Promote an immutable ruleset version before enabling S3 saves' },
  ])('sends corrected edits after a definitive %j rejection', (body) => {
    hydrateSpec();
    service.saveSpec(sampleProject.id, 'rejected').subscribe({ error: () => undefined });
    const rejected = httpMock.expectOne(specUrl);
    rejected.flush(body, { status: 409, statusText: 'Conflict' });
    service.saveSpec(sampleProject.id, 'corrected').subscribe();
    const next = httpMock.expectOne(specUrl);
    expect(next.request.body.content).toBe('corrected');
    expect(next.request.headers.get('If-Match')).toBe(etag(0));
    expect(next.request.body.saveRequestId).not.toBe(rejected.request.body.saveRequestId);
    next.flush({ format: 'yaml', content: 'corrected', specRevision: '1', etag: etag(1) });
  });

  it.each(['SPEC_SAVE_IDENTITY_CONFLICT', 'OTHER_CONFLICT'])(
    'keeps the unresolved request identity for %s',
    (code) => {
      hydrateSpec();
      service.saveSpec(sampleProject.id, 'first').subscribe({ error: () => undefined });
      const first = httpMock.expectOne(specUrl);
      first.flush({ code }, { status: 409, statusText: 'Conflict' });
      service.saveSpec(sampleProject.id, 'second').subscribe({ error: () => undefined });
      const replay = httpMock.expectOne(specUrl);
      expect(replay.request.body).toEqual(first.request.body);
      replay.flush({ code }, { status: 409, statusText: 'Conflict' });
      httpMock.expectNone(specUrl);
    },
  );

  it('resolves an unacknowledged save before sending newer edits', async () => {
    hydrateSpec();
    service.saveSpec(sampleProject.id, 'first').subscribe({ error: () => undefined });
    const first = httpMock.expectOne(specUrl);
    const body = first.request.body;
    first.flush({}, { status: 503, statusText: 'Unavailable' });
    await new Promise((resolve) => setTimeout(resolve, 150));
    httpMock.expectOne(specUrl).flush({}, { status: 503, statusText: 'Unavailable' });
    service.saveSpec(sampleProject.id, 'second').subscribe();
    const replay = httpMock.expectOne(specUrl);
    expect(replay.request.body).toEqual(body);
    expect(replay.request.headers.get('If-Match')).toBe(etag(0));
    replay.flush({ format: 'yaml', content: 'first', specRevision: '1', etag: etag(1) });
    const next = httpMock.expectOne(specUrl);
    expect(next.request.body.content).toBe('second');
    expect(next.request.headers.get('If-Match')).toBe(etag(1));
    next.flush({ format: 'yaml', content: 'second', specRevision: '2', etag: etag(2) });
  });
});
