import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { ListProjectsResponse, Project } from '@apiora/contracts';
import { API_BASE_URL } from '../../../core/config/api-url';
import { ProjectSpecSessionService } from './project-spec-session.service';
import { ProjectsService } from './projects.service';

const sampleProject: Project = {
  id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  workspaceId: '550e8400-e29b-41d4-a716-446655440000',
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
      id: '6ba7b810-9dad-41d1-80b4-00c04fd430c8',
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
      id: '7d444840-9dc0-41d1-b245-5c55b25aa778',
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

  it('does not rebind delayed lint results during overlapping saves', () => {
    const session = TestBed.inject(ProjectSpecSessionService);
    const id = sampleProject.id;
    hydrateSpec();
    service.saveSpec(id, 'first').subscribe();
    const first = httpMock.expectOne(specUrl);
    service.saveSpec(id, 'second').subscribe();
    const replay = httpMock.expectOne(specUrl);
    expect(replay.request.body.saveRequestId).toBe(first.request.body.saveRequestId);
    const saved = { format: 'yaml', content: 'first', specRevision: '1', etag: etag(1) };
    replay.flush(saved);
    const second = httpMock.expectOne(specUrl);
    expect(session.sourceForRevision(id, '1')).toBe('first');
    second.flush({ ...saved, content: 'second', specRevision: '2', etag: etag(2) });
    first.flush(saved);
    expect(session.sourceForRevision(id, '1')).toBeUndefined();
    expect(session.sourceForRevision(id, '2')).toBe('second');
    service.saveSpec(id, 'third').subscribe();
    const third = httpMock.expectOne(specUrl);
    expect(third.request.headers.get('If-Match')).toBe(etag(2));
    third.flush({ ...saved, content: 'third', specRevision: '3', etag: etag(3) });
    session.clear(id);
    expect(session.sourceForRevision(id, '3')).toBeUndefined();
  });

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

  it('retains the revision through local overflow and an explicit HTTP 400', () => {
    hydrateSpec();
    const id = sampleProject.id;
    let failures = 0;
    service.saveSpec(id, '#'.repeat(500_001)).subscribe({ error: () => failures++ });
    httpMock.expectNone(specUrl);
    service.saveSpec(id, 'invalid').subscribe({ error: () => failures++ });
    const refused = httpMock.expectOne(specUrl);
    refused.flush({}, { status: 400, statusText: 'Bad Request' });
    expect(failures).toBe(2);

    service.saveSpec(id, 'corrected').subscribe();
    const next = httpMock.expectOne(specUrl);
    expect(next.request.headers.get('If-Match')).toBe(etag(0));
    expect(next.request.body.content).toBe('corrected');
    expect(next.request.body.saveRequestId).not.toBe(refused.request.body.saveRequestId);
    next.flush({ format: 'yaml', content: 'corrected', specRevision: '1', etag: etag(1) });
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
