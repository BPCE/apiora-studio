import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/services/auth.service';
import { GuidelinesCatalogService } from '../../../core/guidelines/guidelines-catalog.service';
import { ProjectClientStateService } from '../../projects/services/project-client-state.service';
import { ProjectsService } from '../../projects/services/projects.service';
import { WorkspaceShellComponent } from './workspace-shell.component';

type ShellTestApi = {
  switchForm: FormGroup;
  switching(): boolean;
  submitSwitchWorkspace(): void;
  workspaceError(): string;
  emailError(): string;
  passwordError(): string;
};

describe('WorkspaceShellComponent', () => {
  let fixture: ComponentFixture<WorkspaceShellComponent>;
  let component: ShellTestApi;
  let router: Router;
  const login = vi.fn();
  const list = vi.fn();
  const toastShow = vi.fn();
  const ensureLoaded = vi.fn();

  beforeEach(async () => {
    login.mockReset();
    list.mockReset();
    toastShow.mockClear();
    ensureLoaded.mockReset();
    login.mockReturnValue(of({ token: 'new-jwt' }));
    list.mockReturnValue(
      of({
        items: [],
        page: 1,
        limit: 20,
        hasNext: false,
      }),
    );

    await TestBed.configureTestingModule({
      imports: [WorkspaceShellComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideRouter([{ path: 'workspace', children: [] }]),
        {
          provide: AuthService,
          useValue: {
            token: () => null,
            login,
            logout: vi.fn(),
          },
        },
        { provide: ProjectsService, useValue: { list } },
        { provide: ToastService, useValue: { show: toastShow } },
        {
          provide: GuidelinesCatalogService,
          useValue: { ensureLoaded },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture = TestBed.createComponent(WorkspaceShellComponent);
    component = fixture.componentInstance as unknown as ShellTestApi;
    fixture.detectChanges();
  });

  it('prefetches guidelines on init', () => {
    expect(ensureLoaded).toHaveBeenCalled();
  });

  it('does not call login when the switch form is empty', () => {
    component.submitSwitchWorkspace();

    expect(component.workspaceError()).toBe('Workspace is required.');
    expect(component.emailError()).toBe('Email is required.');
    expect(component.passwordError()).toBe('Password is required.');
    expect(login).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('shows a password reveal control and a submit button in the switch panel', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const openButton = compiled.querySelector(
      'button[aria-controls="switch-workspace-panel"]',
    ) as HTMLButtonElement | null;
    openButton?.click();
    fixture.detectChanges();

    expect(compiled.querySelector('.apiora-input__toggle')).not.toBeNull();
    expect(compiled.querySelector('button[type="submit"]')?.textContent).toContain(
      'Switch workspace',
    );
  });

  it('logs in and opens the workspace dashboard of the new session', () => {
    component.switchForm.patchValue({
      workspace: 'Acme',
      email: 'team@acme.test',
      password: 'secret',
    });

    component.submitSwitchWorkspace();

    expect(login).toHaveBeenCalledWith({
      email: 'team@acme.test',
      password: 'secret',
    });
    expect(toastShow).toHaveBeenCalledWith('Workspace switched.', { variant: 'success' });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/workspace');
    expect(component.switching()).toBe(false);
  });

  it('reloads the dashboard when already on /workspace', async () => {
    Object.defineProperty(router, 'url', { configurable: true, get: () => '/workspace' });
    component.switchForm.patchValue({
      workspace: 'Acme',
      email: 'team@acme.test',
      password: 'secret',
    });

    component.submitSwitchWorkspace();
    await Promise.resolve();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/', { skipLocationChange: true });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/workspace');
  });

  it('keeps the current workspace when credentials are rejected', () => {
    login.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 401,
            error: { message: 'Invalid credentials' },
          }),
      ),
    );
    component.switchForm.patchValue({
      workspace: 'Acme',
      email: 'team@acme.test',
      password: 'wrong',
    });

    component.submitSwitchWorkspace();

    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(toastShow).toHaveBeenCalledWith('Invalid credentials', { variant: 'danger' });
    expect(component.switching()).toBe(false);
  });

  it('shows the resume banner from the latest project and hides it after that project is cleared', () => {
    const resumeProject = {
      id: 'p1',
      workspaceId: 'w1',
      title: 'test',
      slug: 'test',
      description: '',
      projectType: 'rest' as const,
      specFamily: 'openapi' as const,
      specVersion: '3.0.3',
      documentVersion: '1.0.0',
      currentStep: 'info' as const,
      activeRulesetId: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-09-16T00:00:00.000Z',
    };
    list.mockReturnValue(
      of({
        items: [resumeProject],
        page: 1,
        limit: 20,
        hasNext: false,
      }),
    );

    fixture = TestBed.createComponent(WorkspaceShellComponent);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('A current project journey is in progress.');
    expect(compiled.textContent).toContain('Return to current project');

    TestBed.inject(ProjectClientStateService).clear('p1');
    fixture.detectChanges();

    expect(compiled.textContent).not.toContain('Return to current project');
    expect(compiled.textContent).not.toContain('A current project journey is in progress.');
  });
});
