import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../core/auth/services/auth.service';
import { OasCheckApiService } from '../../../../core/oas-check/oas-check-api.service';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { OasYamlEditorComponent } from '../../components/oas-yaml-editor/oas-yaml-editor.component';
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
        rulesetId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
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
                    id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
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
                    id: '6ba7b810-9dad-41d1-80b4-00c04fd430c8',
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
                    id: '7d444840-9dc0-41d1-b245-5c55b25aa778',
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
                    id: '550e8400-e29b-41d4-a716-446655440000',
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

  it.each([19_999, 20_000, 20_001])('submits only compliant drafts at %i lines', (lines) => {
    for (const units of [499_999, 500_000, 500_001]) {
      const content = ('# comment\n'.repeat(lines - 1) + '#').padEnd(units, 'x');
      page.yaml.set(content);
      check.mockClear();
      page.check();
      expect(check).toHaveBeenCalledTimes(lines > 20_000 || units > 500_000 ? 0 : 1);
    }
    page.yaml.set('openapi: 3.1.0');
    page.check();
    expect(check).toHaveBeenCalledOnce();
  });

  it('checks only the latest pending edit, including invalid and cleared inputs', () => {
    const editor: OasYamlEditorComponent = fixture.debugElement.query(
      By.directive(OasYamlEditorComponent),
    ).componentInstance;
    let pending = 'paths: [';
    vi.spyOn(editor, 'flushPendingChange').mockImplementation(() =>
      editor.yamlChange.emit(pending),
    );
    page.check();
    expect(check).toHaveBeenLastCalledWith(expect.objectContaining({ content: pending }));
    pending = 'openapi: 3.1.0\npaths: {}';
    page.check();
    page.check();
    expect(check).toHaveBeenLastCalledWith(expect.objectContaining({ content: pending }));
    pending = '';
    page.check();
    expect(check).toHaveBeenCalledTimes(3);
    expect(page.result()?.problems[0]?.code).toBe('empty-spec');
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
    expect(
      page.result()?.problems.some((problem) => problem.code === 'operation-operationId'),
    ).toBe(true);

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

    page.onRulesetChange('550e8400-e29b-41d4-a716-446655440000');
    fixture.detectChanges();

    expect(check).toHaveBeenCalledTimes(2);
    expect(check).toHaveBeenLastCalledWith({
      content: expect.stringContaining('openapi: 3.0.3'),
      rulesetId: '550e8400-e29b-41d4-a716-446655440000',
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
