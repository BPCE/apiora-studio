import { randomUUID } from 'node:crypto';

import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { Project, ProjectLintResponse, Ruleset } from '@apiora/contracts';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { ProjectLintNavigationService } from '../../../projects/services/project-lint-navigation.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { WorkspaceLinterPage } from './workspace-linter.page';

type LinterPageApi = {
  loading(): boolean;
  loadFailed(): boolean;
  rows(): Array<{ project: Project; lint: ProjectLintResponse | null }>;
  openOasCheck(): void;
  openProjectLinter(row: { project: Project; lint: ProjectLintResponse | null }): void;
};

const PROJECT_ID = randomUUID();
const WORKSPACE_ID = randomUUID();
const PUBLISHED_LINT_JOB_ID = randomUUID();
const RULESET_ID = randomUUID();

const sampleProject: Project = {
  id: PROJECT_ID,
  workspaceId: WORKSPACE_ID,
  title: 'Payments API',
  slug: 'payments-api',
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

const sampleLint: ProjectLintResponse = {
  lintedAt: '2026-08-25T10:00:00.000Z',
  hasErrors: true,
  summary: { error: 2, warn: 1, info: 0, hint: 0 },
  publicationId: PUBLISHED_LINT_JOB_ID,
  requestedJobId: null,
  requestedGeneration: '1',
  total: 0,
  rulesetId: null,
};

const sampleRuleset: Ruleset = {
  id: RULESET_ID,
  name: 'Business API (default)',
  slug: 'bpce-business-api',
  description: '',
  source: 'builtin',
  isPlatformDefault: true,
  git: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('WorkspaceLinterPage', () => {
  let fixture: ComponentFixture<WorkspaceLinterPage>;
  let page: LinterPageApi;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  const list = vi.fn();
  const getLint = vi.fn();
  const update = vi.fn();
  const listWorkspace = vi.fn();
  const openProjectLinter = vi.fn();

  beforeEach(async () => {
    list.mockReset();
    getLint.mockReset();
    update.mockReset();
    listWorkspace.mockReset();
    openProjectLinter.mockReset();
    list.mockReturnValue(of({ items: [], page: 1, limit: 100, hasNext: false }));
    getLint.mockReturnValue(of(sampleLint));
    listWorkspace.mockReturnValue(of({ items: [sampleRuleset] }));

    await TestBed.configureTestingModule({
      imports: [WorkspaceLinterPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { token: () => null, logout: vi.fn(), login: vi.fn() },
        },
        {
          provide: ProjectsService,
          useValue: { list, getLint, update },
        },
        {
          provide: RulesetsApiService,
          useValue: { listWorkspace },
        },
        {
          provide: ProjectLintNavigationService,
          useValue: { openProjectLinter },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkspaceLinterPage);
    page = fixture.componentInstance as unknown as LinterPageApi;
    navigateByUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture.detectChanges();
  });

  it('shows an empty state when the workspace has no projects', () => {
    expect(page.loading()).toBe(false);
    expect(page.rows()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('No projects yet');
  });

  it('lists projects with Spectral summaries and a ruleset select', () => {
    list.mockReturnValue(of({ items: [sampleProject], page: 1, limit: 100, hasNext: false }));

    fixture = TestBed.createComponent(WorkspaceLinterPage);
    page = fixture.componentInstance as unknown as LinterPageApi;
    fixture.detectChanges();

    expect(getLint).toHaveBeenCalledWith(PROJECT_ID);
    expect(listWorkspace).toHaveBeenCalled();
    expect(page.rows()[0]?.project.title).toBe('Payments API');
    expect(fixture.nativeElement.textContent).toContain('Ruleset');
    expect(fixture.nativeElement.textContent).toContain('Business API (default)');
  });

  it('navigates to OAS Check', () => {
    page.openOasCheck();
    expect(navigateByUrl).toHaveBeenCalledWith('/workspace/oas/check');
  });

  it('opens the project linter tab', () => {
    page.openProjectLinter({ project: sampleProject, lint: sampleLint });
    expect(openProjectLinter).toHaveBeenCalledWith(PROJECT_ID, 'info');
  });

  it('shows a load failure empty state', () => {
    list.mockReturnValue(throwError(() => new Error('boom')));

    fixture = TestBed.createComponent(WorkspaceLinterPage);
    page = fixture.componentInstance as unknown as LinterPageApi;
    fixture.detectChanges();

    expect(page.loadFailed()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Could not load lint results');
  });
});
