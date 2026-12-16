import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../../../core/config/api-url';
import type { ListWorkspacesResponse, Workspace } from '@apiora/contracts';
import { WorkspacesService } from './workspaces.service';

describe('WorkspacesService', () => {
  let service: WorkspacesService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(WorkspacesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('lists workspaces with pagination params', () => {
    const response: ListWorkspacesResponse = {
      items: [],
      page: 2,
      limit: 10,
      hasNext: false,
    };

    service.list(2, 10).subscribe((body) => expect(body).toEqual(response));

    const req = httpMock.expectOne(
      (r) =>
        r.url === `${API_BASE_URL}/workspaces` &&
        r.params.get('page') === '2' &&
        r.params.get('limit') === '10',
    );
    expect(req.request.method).toBe('GET');
    req.flush(response);
  });

  it('creates a workspace', () => {
    const workspace: Workspace = {
      id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      name: 'Acme',
      slug: 'acme',
      email: 'owner@test.com',
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    service
      .create({ name: 'Acme', email: 'owner@test.com', password: 'secret123' })
      .subscribe((body) => expect(body).toEqual(workspace));

    const req = httpMock.expectOne(`${API_BASE_URL}/workspaces`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      name: 'Acme',
      email: 'owner@test.com',
      password: 'secret123',
    });
    req.flush(workspace);
  });

  it('deletes a workspace by id', () => {
    service.delete('ws-1').subscribe((body) => expect(body).toBeNull());

    const req = httpMock.expectOne(`${API_BASE_URL}/workspaces/ws-1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('resets a workspace password', () => {
    service.resetPassword('ws-1', 'new-secret-12').subscribe((body) => {
      expect(body).toBeNull();
    });

    const req = httpMock.expectOne(
      `${API_BASE_URL}/workspaces/ws-1/reset-password`,
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ password: 'new-secret-12' });
    req.flush(null);
  });

  it('updates a workspace status', () => {
    const workspace: Workspace = {
      id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      name: 'Acme',
      slug: 'acme',
      email: 'owner@test.com',
      status: 'archived',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    };

    service.updateStatus('ws-1', 'archived').subscribe((body) => {
      expect(body).toEqual(workspace);
    });

    const req = httpMock.expectOne(`${API_BASE_URL}/workspaces/ws-1/status`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ status: 'archived' });
    req.flush(workspace);
  });
});
