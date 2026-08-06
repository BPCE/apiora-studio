import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
};

describe('WorkspacePage', () => {
  let fixture: ComponentFixture<WorkspacePage>;
  let component: WorkspaceTestApi;
  const list = vi.fn();
  const create = vi.fn();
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
    list.mockReturnValue(
      of({
        items: [sampleProject],
        page: 1,
        limit: 20,
        hasNext: false,
      }),
    );
    create.mockReturnValue(of(sampleProject));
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
          useValue: { list, create },
        },
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkspacePage);
    component = fixture.componentInstance as unknown as WorkspaceTestApi;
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
});
