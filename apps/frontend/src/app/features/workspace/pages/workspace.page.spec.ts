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
  const importProject = vi.fn();
  const get = vi.fn();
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
    activeRulesetId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  beforeEach(async () => {
    list.mockClear();
    create.mockClear();
    importProject.mockClear();
    get.mockClear();

    list.mockReturnValue(
      of({
        items: [sampleProject],
        page: 1,
        limit: 20,
        hasNext: false,
      }),
    );
    create.mockReturnValue(of(sampleProject));
    importProject.mockReturnValue(of(sampleProject));
    get.mockReturnValue(of(sampleProject));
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
          useValue: { list, create, importProject, get },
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

    expect(create).toHaveBeenCalledWith({ title: 'Customer API', specVersion: '3.0.3' });
    expect(component.creating()).toBe(false);
  });

  it('handles project list prefetch failure gracefully', () => {
    list.mockReturnValue(throwError(() => new Error('network')));

    fixture = TestBed.createComponent(WorkspacePage);
    fixture.detectChanges();

    expect(list).toHaveBeenCalled();
  });

  it('shows an error toast when OpenAPI import fails', () => {
    importProject.mockReturnValue(throwError(() => new Error('request entity too large')));

    const page = fixture.componentInstance as unknown as {
      submitOpenApiImport(result: { yaml: string; fileName: string }): void;
      importing(): boolean;
    };

    page.submitOpenApiImport({
      yaml: 'openapi: 3.0.3\ninfo:\n  title: Swagger Petstore Large\n  version: 1.0.0\npaths: {}\n',
      fileName: 'petstore-large-10k.yaml',
    });

    expect(importProject).toHaveBeenCalledWith({
      content: expect.any(String),
      title: 'Swagger Petstore Large',
    });
    expect(page.importing()).toBe(false);
    expect(toastShow).toHaveBeenCalledWith('Could not import OpenAPI file. Try again.', {
      variant: 'danger',
    });
  });

  it('imports via POST /projects/import and navigates to the editor', () => {
    const created: Project = {
      ...sampleProject,
      id: 'p-ok',
      title: 'Payments API',
      slug: 'payments-api',
    };
    importProject.mockReturnValue(of(created));

    const page = fixture.componentInstance as unknown as {
      submitOpenApiImport(result: { yaml: string; fileName: string }): void;
      importing(): boolean;
    };

    page.submitOpenApiImport({
      yaml: 'openapi: 3.0.3\ninfo:\n  title: Payments API\n  version: 1.0.0\npaths: {}\n',
      fileName: 'payments.yaml',
    });

    expect(importProject).toHaveBeenCalledWith({
      content: expect.any(String),
      title: 'Payments API',
    });
    expect(page.importing()).toBe(false);
    expect(toastShow).toHaveBeenCalledWith('Imported "Payments API".', {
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

  it('marks undeveloped hub and quick-action cards as coming soon', () => {
    const host = fixture.nativeElement as HTMLElement;
    const hubSoon = host.querySelectorAll('.workspace-dashboard__hub-card--coming-soon');
    const quickSoon = host.querySelectorAll('.workspace-dashboard__quick-card--coming-soon');

    expect(hubSoon.length).toBe(3);
    expect(quickSoon.length).toBe(3);
    hubSoon.forEach((card) => {
      expect(card.getAttribute('aria-disabled')).toBe('true');
    });
    quickSoon.forEach((card) => {
      expect(card.getAttribute('aria-disabled')).toBe('true');
    });
  });

  it('still toasts when a coming-soon hub card is clicked', () => {
    const page = fixture.componentInstance as unknown as {
      onHubCard(card: { action: string; comingSoonKey?: string }): void;
    };

    page.onHubCard({ action: 'coming-soon', comingSoonKey: 'trainings' });

    expect(toastShow).toHaveBeenCalledWith('"trainings" is coming soon.', { variant: 'info' });
  });
});
