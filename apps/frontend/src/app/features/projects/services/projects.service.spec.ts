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
});
