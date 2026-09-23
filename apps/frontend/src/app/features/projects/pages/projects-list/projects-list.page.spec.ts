import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { of } from 'rxjs';
import { vi } from 'vitest';

import type { Project } from '@apiora/contracts';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { ProjectClientStateService } from '../../services/project-client-state.service';
import { ProjectsService } from '../../services/projects.service';
import { ProjectsListPage } from './projects-list.page';

describe('ProjectsListPage', () => {
  let fixture: ComponentFixture<ProjectsListPage>;
  const list = vi.fn();
  const create = vi.fn();
  const deleteProject = vi.fn();
  const importProject = vi.fn();
  let toastShow: ReturnType<typeof vi.fn>;

  const sampleProject: Project = {
    id: 'p1',
    workspaceId: 'w1',
    title: 'Customer Management API',
    slug: 'customer-management-api',
    description: 'REST API to manage customers',
    projectType: 'rest',
    specFamily: 'openapi',
    specVersion: '3.0.3',
    documentVersion: '1.0.0',
    currentStep: 'info',
    activeRulesetId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-03-20T00:00:00.000Z',
  };

  beforeEach(async () => {
    list.mockReturnValue(
      of({
        items: [sampleProject],
        page: 1,
        limit: 100,
        hasNext: false,
      }),
    );
    create.mockReturnValue(of(sampleProject));
    deleteProject.mockReturnValue(of(undefined));
    importProject.mockReturnValue(of(sampleProject));
    toastShow = vi.fn();

    await TestBed.configureTestingModule({
      imports: [ProjectsListPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            token: () => `header.${btoa(JSON.stringify({ slug: 'retail-platform' }))}.sig`,
            logout: vi.fn(),
            login: vi.fn(),
          },
        },
        {
          provide: ProjectsService,
          useValue: { list, create, delete: deleteProject, importProject },
        },
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProjectsListPage);
    fixture.detectChanges();
  });

  it('loads and renders projects without a status filter', () => {
    expect(list).toHaveBeenCalled();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Customer Management API');
    expect(compiled.textContent).not.toContain('All statuses');
    expect(compiled.textContent).not.toContain('Draft');
  });

  it('opens a confirmation modal before deleting a project', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const deleteButton = compiled.querySelector('.projects-list__delete-btn') as HTMLButtonElement;

    deleteButton.click();
    fixture.detectChanges();

    expect(deleteProject).not.toHaveBeenCalled();
    expect(compiled.textContent).toContain('Delete project');
    expect(compiled.textContent).toContain('This action cannot be undone.');

    const confirmButton = Array.from(compiled.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Delete project',
    ) as HTMLButtonElement | undefined;

    expect(confirmButton).toBeTruthy();
    confirmButton?.click();
    fixture.detectChanges();

    expect(deleteProject).toHaveBeenCalledWith('p1');
  });

  it('drops resume and editor cache after the current project is deleted', () => {
    const clientState = TestBed.inject(ProjectClientStateService);
    expect(clientState.resumeProject()?.id).toBe('p1');

    list.mockReturnValue(
      of({
        items: [],
        page: 1,
        limit: 100,
        hasNext: false,
      }),
    );

    const compiled = fixture.nativeElement as HTMLElement;
    const deleteButton = compiled.querySelector('.projects-list__delete-btn') as HTMLButtonElement;
    deleteButton.click();
    fixture.detectChanges();

    const confirmButton = Array.from(compiled.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Delete project',
    ) as HTMLButtonElement | undefined;
    confirmButton?.click();
    fixture.detectChanges();

    expect(deleteProject).toHaveBeenCalledWith('p1');
    expect(clientState.resumeProject()).toBeNull();
    expect(compiled.textContent).not.toContain('Return to current project');
  });

  it('opens the import modal from New project', () => {
    const page = fixture.componentInstance as unknown as {
      openNewProjectModal(): void;
      openImportFromNewProject(): void;
      newProjectModalOpen(): boolean;
      importModalOpen(): boolean;
    };

    page.openNewProjectModal();
    fixture.detectChanges();
    expect(page.newProjectModalOpen()).toBe(true);

    page.openImportFromNewProject();
    fixture.detectChanges();

    expect(page.newProjectModalOpen()).toBe(false);
    expect(page.importModalOpen()).toBe(true);
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Import OpenAPI');
  });
});
