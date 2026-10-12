import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { OasCheckApiService } from '../../../../core/oas-check/oas-check-api.service';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { OasCheckPage } from './oas-check.page';

type CheckPageApi = {
  yaml: { set(value: string): void };
  result(): { ok: boolean; problems: Array<{ code: string }> } | null;
  onRulesetChange(nextId: string | null): void;
  check(): void;
  clear(): void;
  checking(): boolean;
  checkError(): string | null;
  activeSeverityFilter(): string | null;
  toggleSeverityFilter(severity: 'error' | 'warn' | 'info'): void;
};

describe('OasCheckPage', () => {
  let fixture: ComponentFixture<OasCheckPage>;
  let page: CheckPageApi;
  const check = vi.fn();

  beforeEach(async () => {
    check.mockReset();
    check.mockReturnValue(
      of({
        ok: false,
        summary: { error: 1, warn: 0, info: 0 },
        problems: [
          {
            severity: 'error' as const,
            code: 'operation-operationId',
            message: 'Operation must have operationId.',
          },
        ],
        problemsTruncated: false,
        rulesetId: '11111111-1111-4111-8111-111111111111',
      }),
    );

    await TestBed.configureTestingModule({
      imports: [OasCheckPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { token: () => null, logout: vi.fn(), login: vi.fn() },
        },
        {
          provide: ProjectsService,
          useValue: {
            list: () => of({ items: [], page: 1, limit: 20, hasNext: false }),
            update: () => of(null),
          },
        },
        {
          provide: ToastService,
          useValue: { show: vi.fn() },
        },
        {
          provide: RulesetsApiService,
          useValue: {
            listWorkspace: () =>
              of({
                items: [
                  {
                    id: '11111111-1111-4111-8111-111111111111',
                    name: 'Business API (default)',
                    slug: 'bpce-business-api',
                    description: '',
                    source: 'builtin' as const,
                    isPlatformDefault: true,
                    git: null,
                    createdAt: '2026-01-01T00:00:00.000Z',
                    updatedAt: '2026-01-01T00:00:00.000Z',
                  },
                  {
                    id: '33333333-3333-4333-8333-333333333333',
                    name: 'Universal',
                    slug: 'bpce-universal',
                    description: '',
                    source: 'builtin' as const,
                    isPlatformDefault: false,
                    git: null,
                    createdAt: '2026-01-01T00:00:00.000Z',
                    updatedAt: '2026-01-01T00:00:00.000Z',
                  },
                  {
                    id: '44444444-4444-4444-8444-444444444444',
                    name: 'Main',
                    slug: 'bpce-main',
                    description: '',
                    source: 'builtin' as const,
                    isPlatformDefault: false,
                    git: null,
                    createdAt: '2026-01-01T00:00:00.000Z',
                    updatedAt: '2026-01-01T00:00:00.000Z',
                  },
                  {
                    id: '22222222-2222-4222-8222-222222222222',
                    name: 'adidas',
                    slug: 'adidas',
                    description: '',
                    source: 'uploaded' as const,
                    isPlatformDefault: false,
                    git: { entryPath: '.spectral.yml' },
                    createdAt: '2026-01-01T00:00:00.000Z',
                    updatedAt: '2026-01-01T00:00:00.000Z',
                  },
                ],
              }),
          },
        },
        {
          provide: OasCheckApiService,
          useValue: { check },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OasCheckPage);
    page = fixture.componentInstance as unknown as CheckPageApi;
    fixture.detectChanges();
  });

  it('loads catalogue rulesets and runs Spectral check via the API', () => {
    page.yaml.set(`openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`);
    page.check();
    fixture.detectChanges();

    expect(check).toHaveBeenCalledWith({
      content: expect.stringContaining('openapi: 3.0.3'),
      rulesetId: null,
    });
    expect(page.result()?.ok).toBe(false);
    expect(page.result()?.problems.some((problem) => problem.code === 'operation-operationId')).toBe(
      true,
    );

    page.clear();
    expect(page.result()).toBeNull();
  });

  it('re-runs when the ruleset changes after a spec is loaded', () => {
    page.yaml.set(`openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`);
    page.check();
    fixture.detectChanges();
    expect(check).toHaveBeenCalledTimes(1);

    page.onRulesetChange('22222222-2222-4222-8222-222222222222');
    fixture.detectChanges();

    expect(check).toHaveBeenCalledTimes(2);
    expect(check).toHaveBeenLastCalledWith({
      content: expect.stringContaining('openapi: 3.0.3'),
      rulesetId: '22222222-2222-4222-8222-222222222222',
    });
  });

  it('surfaces an error when the check API fails', () => {
    check.mockReturnValue(throwError(() => new Error('network')));
    page.yaml.set('openapi: 3.0.3\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n');
    page.check();
    fixture.detectChanges();

    expect(page.result()).toBeNull();
    expect(page.checkError()).toContain('Could not run Spectral check');
  });

  it('toggles severity filters and clears them on a new check', () => {
    page.yaml.set(`openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`);
    page.check();
    fixture.detectChanges();

    page.toggleSeverityFilter('error');
    expect(page.activeSeverityFilter()).toBe('error');

    page.toggleSeverityFilter('error');
    expect(page.activeSeverityFilter()).toBeNull();

    page.toggleSeverityFilter('warn');
    expect(page.activeSeverityFilter()).toBe('warn');

    page.check();
    fixture.detectChanges();
    expect(page.activeSeverityFilter()).toBeNull();
  });
});
