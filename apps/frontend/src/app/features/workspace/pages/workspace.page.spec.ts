import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { Project } from '@apiora/contracts';
import { AuthService } from '../../../core/auth/services/auth.service';
import { ProjectsService } from '../../projects/services/projects.service';
import { WorkspacePage } from './workspace.page';

type WorkspaceTestApi = {
  workspaceLabel(): string;
  creating(): boolean;
  openNewRestApiModal(): void;
  submitNewRestApi(): void;
  restApiForm: { patchValue(value: { title: string }): void };
  onSetting(setting: { title: string; route?: string; comingSoonKey?: string }): void;
};

describe('WorkspacePage', () => {
  let fixture: ComponentFixture<WorkspacePage>;
  let component: WorkspaceTestApi;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  const list = vi.fn();
  const create = vi.fn();
  const saveSpec = vi.fn();
  const get = vi.fn();
  const deleteProject = vi.fn();
  let toastShow: ReturnType<typeof vi.fn>;

  const sampleProject: Project = {
    id: 'p1',
    workspaceId: 'w1',
    title: 'Project 1',
    slug: 'project-1',
    description: '',
    projectType: 'rest',
    specFamily: 'openapi',
    specVersion: '3.0.3',
    documentVersion: '1.0.0',
    currentStep: 'info',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  beforeEach(async () => {
    list.mockClear();
    create.mockClear();
    saveSpec.mockClear();
    get.mockClear();
    deleteProject.mockClear();

    list.mockReturnValue(
      of({
        items: [sampleProject],
        page: 1,
        limit: 20,
        hasNext: false,
      }),
    );
    create.mockReturnValue(of(sampleProject));
    saveSpec.mockReturnValue(of({ format: 'yaml', content: 'openapi: 3.0.3\n' }));
    get.mockReturnValue(of(sampleProject));
    deleteProject.mockReturnValue(of(undefined));
    toastShow = vi.fn();

    await TestBed.configureTestingModule({
      imports: [WorkspacePage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([
          {
            path: 'workspace/projects/:projectId/info',
            children: [],
          },
        ]),
        {
          provide: AuthService,
          useValue: {
            token: () =>
              `header.${btoa(JSON.stringify({ name: 'Retail Platform', slug: 'retail-platform' }))}.sig`,
            logout: vi.fn(),
            login: vi.fn(),
          },
        },
        {
          provide: ProjectsService,
          useValue: { list, create, saveSpec, get, delete: deleteProject },
        },
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkspacePage);
    component = fixture.componentInstance as unknown as WorkspaceTestApi;
    const router = TestBed.inject(Router);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
  });

  it('displays workspace label from the jwt slug', () => {
    expect(component.workspaceLabel()).toBe('Retail Platform');
  });

  it('prefetches projects on init', () => {
    expect(list).toHaveBeenCalled();
  });

  it('creates a project from the new REST API modal', () => {
    const created: Project = {
      ...sampleProject,
      id: 'p2',
      title: 'Customer API',
      slug: 'customer-api',
    };
    create.mockReturnValue(of(created));

    component.openNewRestApiModal();
    component.restApiForm.patchValue({ title: 'Customer API' });
    component.submitNewRestApi();

    expect(create).toHaveBeenCalledWith({ title: 'Customer API' });
    expect(component.creating()).toBe(false);
  });

  it('handles project list prefetch failure gracefully', () => {
    list.mockReturnValue(throwError(() => new Error('network')));

    fixture = TestBed.createComponent(WorkspacePage);
    fixture.detectChanges();

    expect(list).toHaveBeenCalled();
  });

  it('rolls back the created project when OpenAPI import saveSpec fails', () => {
    const created: Project = {
      ...sampleProject,
      id: 'p-import',
      title: 'Swagger Petstore Large',
      slug: 'swagger-petstore-large',
    };
    create.mockReturnValue(of(created));
    saveSpec.mockReturnValue(throwError(() => new Error('request entity too large')));

    const page = fixture.componentInstance as unknown as {
      submitOpenApiImport(result: { yaml: string; fileName: string }): void;
      importing(): boolean;
    };

    page.submitOpenApiImport({
      yaml: 'openapi: 3.0.3\ninfo:\n  title: Swagger Petstore Large\n  version: 1.0.0\npaths: {}\n',
      fileName: 'petstore-large-10k.yaml',
    });

    expect(create).toHaveBeenCalledWith({ title: 'Swagger Petstore Large' });
    expect(saveSpec).toHaveBeenCalledWith('p-import', expect.any(String));
    expect(deleteProject).toHaveBeenCalledWith('p-import');
    expect(get).not.toHaveBeenCalled();
    expect(page.importing()).toBe(false);
    expect(toastShow).toHaveBeenCalledWith('Could not import OpenAPI file. Try again.', {
      variant: 'danger',
    });
  });

  it('keeps the project when saveSpec succeeds without calling get', () => {
    const created: Project = {
      ...sampleProject,
      id: 'p-ok',
      title: 'Payments API',
      slug: 'payments-api',
    };
    create.mockReturnValue(of(created));
    saveSpec.mockReturnValue(of({ format: 'yaml', content: 'openapi: 3.0.3\n' }));

    const page = fixture.componentInstance as unknown as {
      submitOpenApiImport(result: { yaml: string; fileName: string }): void;
      importing(): boolean;
    };

    page.submitOpenApiImport({
      yaml: 'openapi: 3.0.3\ninfo:\n  title: Payments API\n  version: 1.0.0\npaths: {}\n',
      fileName: 'payments.yaml',
    });

    expect(saveSpec).toHaveBeenCalledWith('p-ok', expect.any(String));
    expect(deleteProject).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(page.importing()).toBe(false);
    expect(toastShow).toHaveBeenCalledWith('Imported "Payments API" into the editor.', {
      variant: 'success',
    });
  });

  it('opens workspace guidelines from the settings card', () => {
    component.onSetting({
      title: 'Guidelines',
      route: '/workspace/guidelines',
    });

    expect(navigateByUrl).toHaveBeenCalledWith('/workspace/guidelines');
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('opens the workspace linter from the settings card', () => {
    component.onSetting({
      title: 'Linter',
      route: '/workspace/linter',
    });

    expect(navigateByUrl).toHaveBeenCalledWith('/workspace/linter');
    expect(toastShow).not.toHaveBeenCalled();
  });
});
