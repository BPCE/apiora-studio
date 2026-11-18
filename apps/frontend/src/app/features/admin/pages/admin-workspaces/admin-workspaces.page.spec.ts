import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { ToastService } from '@apiora/angular-ui';
import { vi } from 'vitest';

import { API_BASE_URL } from '../../../../core/config/api-url';
import { AdminWorkspacesPage } from './admin-workspaces.page';

type AdminWorkspacesTestApi = {
  form: FormGroup;
  submitCreate(): void;
  createError(): string;
  workspaces(): unknown[];
  loading(): boolean;
};

describe('AdminWorkspacesPage', () => {
  let fixture: ComponentFixture<AdminWorkspacesPage>;
  let component: AdminWorkspacesTestApi;
  let httpMock: HttpTestingController;
  let toastShow: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    toastShow = vi.fn();

    await TestBed.configureTestingModule({
      imports: [AdminWorkspacesPage],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminWorkspacesPage);
    component = fixture.componentInstance as unknown as AdminWorkspacesTestApi;
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/workspaces?page=1&limit=20`).flush({
      items: [],
      page: 1,
      limit: 20,
      hasNext: false,
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads workspaces on init', () => {
    expect(component.loading()).toBe(false);
    expect(component.workspaces()).toEqual([]);
  });

  it('creates a workspace with the admin-provided password and opens credentials modal', () => {
    const page = fixture.componentInstance as unknown as AdminWorkspacesTestApi & {
      workspaceModalOpen(): boolean;
      handoffCredentials(): { workspace: string; email: string; password: string } | null;
      workspaceModalStep(): 'manage' | 'handoff';
    };

    component.form.patchValue({
      name: 'Retail',
      email: 'owner@test.com',
      password: 'OwnerPass-123',
    });
    component.submitCreate();

    const req = httpMock.expectOne(`${API_BASE_URL}/workspaces`);
    expect(req.request.body.name).toBe('Retail');
    expect(req.request.body.email).toBe('owner@test.com');
    expect(req.request.body.password).toBe('OwnerPass-123');
    req.flush({
      id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Retail',
      slug: 'retail',
      email: 'owner@test.com',
      status: 'active',
      createdAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    fixture.detectChanges();

    expect(component.workspaces()).toHaveLength(1);
    expect(page.workspaceModalOpen()).toBe(true);
    expect(page.workspaceModalStep()).toBe('handoff');
    expect(page.handoffCredentials()).toEqual({
      workspace: 'Retail',
      email: 'owner@test.com',
      password: 'OwnerPass-123',
    });
  });

  it('does not create a workspace when the password is too short', () => {
    component.form.patchValue({
      name: 'Retail',
      email: 'owner@test.com',
      password: 'short',
    });
    component.submitCreate();

    httpMock.expectNone(`${API_BASE_URL}/workspaces`);
    expect(component.createError()).toContain('Password is required');
  });

  it('fills a generated password without submitting', () => {
    const page = fixture.componentInstance as unknown as AdminWorkspacesTestApi & {
      fillGeneratedCreatePassword(): void;
    };

    page.fillGeneratedCreatePassword();
    const password = component.form.getRawValue().password as string;
    expect(password).toMatch(/[A-Za-z0-9!@#$%&*\-_+=]{12,}/);

    httpMock.expectNone(`${API_BASE_URL}/workspaces`);
  });

  it('resets a workspace password with the admin-provided value and shows credentials', () => {
    const page = fixture.componentInstance as unknown as AdminWorkspacesTestApi & {
      openEditWorkspaceModal(workspace: {
        id: string;
        name: string;
        email: string;
        status: 'active';
      }): void;
      confirmResetPassword(): void;
      resetForm: FormGroup;
      workspaceModalOpen(): boolean;
      workspaceModalStep(): 'manage' | 'handoff';
      handoffCredentials(): { workspace: string; email: string; password: string } | null;
    };

    page.openEditWorkspaceModal({
      id: 'ws-reset',
      name: 'Bruno Workspace',
      email: 'bruno@test.com',
      status: 'active',
    });
    fixture.detectChanges();

    expect(page.workspaceModalOpen()).toBe(true);
    expect(page.workspaceModalStep()).toBe('manage');

    page.resetForm.patchValue({ password: 'ResetPass-123' });
    page.confirmResetPassword();

    const req = httpMock.expectOne(
      `${API_BASE_URL}/workspaces/ws-reset/reset-password`,
    );
    expect(req.request.body.password).toBe('ResetPass-123');
    req.flush(null);
    fixture.detectChanges();

    expect(page.workspaceModalStep()).toBe('handoff');
    expect(page.handoffCredentials()).toEqual({
      workspace: 'Bruno Workspace',
      email: 'bruno@test.com',
      password: 'ResetPass-123',
    });
  });

  it('blocks a workspace from the manage modal', () => {
    const page = fixture.componentInstance as unknown as AdminWorkspacesTestApi & {
      workspaces: { set(value: unknown[]): void };
      openEditWorkspaceModal(workspace: {
        id: string;
        name: string;
        email: string;
        status: 'active';
      }): void;
      toggleWorkspaceStatus(): void;
      selectedWorkspace(): { status: string } | null;
    };

    page.workspaces.set([
      {
        id: '6ba7b810-9dad-41d1-80b4-00c04fd430c8',
        name: 'Blocked Co',
        slug: 'blocked-co',
        email: 'owner@test.com',
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    page.openEditWorkspaceModal({
      id: '6ba7b810-9dad-41d1-80b4-00c04fd430c8',
      name: 'Blocked Co',
      email: 'owner@test.com',
      status: 'active',
    });
    page.toggleWorkspaceStatus();

    const req = httpMock.expectOne(
      `${API_BASE_URL}/workspaces/6ba7b810-9dad-41d1-80b4-00c04fd430c8/status`,
    );
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ status: 'archived' });
    req.flush({
      id: '6ba7b810-9dad-41d1-80b4-00c04fd430c8',
      name: 'Blocked Co',
      slug: 'blocked-co',
      email: 'owner@test.com',
      status: 'archived',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    fixture.detectChanges();

    expect(page.selectedWorkspace()?.status).toBe('archived');
    expect(component.workspaces()[0]).toMatchObject({ status: 'archived' });
  });

  it('surfaces API conflict messages on create failure', () => {
    component.form.patchValue({
      name: 'Retail',
      email: 'owner@test.com',
      password: 'OwnerPass-123',
    });
    component.submitCreate();

    httpMock.expectOne(`${API_BASE_URL}/workspaces`).flush(
      { message: 'Workspace name already exists: Retail' },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    expect(component.createError()).toContain('already exists');
  });

  it('deletes a workspace after confirmation', () => {
    const page = fixture.componentInstance as unknown as AdminWorkspacesTestApi & {
      workspaces: { set(value: unknown[]): void };
      openDeleteModal(workspace: { id: string; name: string }): void;
      confirmDelete(): void;
    };

    page.workspaces.set([
      {
        id: 'ws-del',
        name: 'To Remove',
        slug: 'to-remove',
        email: 'owner@test.com',
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    page.openDeleteModal({ id: 'ws-del', name: 'To Remove' });
    page.confirmDelete();

    const req = httpMock.expectOne(`${API_BASE_URL}/workspaces/ws-del`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    fixture.detectChanges();

    expect(component.workspaces()).toHaveLength(0);
  });
});
