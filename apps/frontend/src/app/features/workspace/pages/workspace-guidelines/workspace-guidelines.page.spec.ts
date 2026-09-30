import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import type { Guideline } from '../../../../core/guidelines/guideline.types';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { GuidelinesCatalogService } from '../../../../core/guidelines/guidelines-catalog.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { WorkspaceGuidelinesPage } from './workspace-guidelines.page';

type GuidelinesPageApi = {
  guidelines(): Guideline[];
  selectedGuideline(): Guideline | null;
  selectGuideline(guideline: Guideline): void;
};

describe('WorkspaceGuidelinesPage', () => {
  let fixture: ComponentFixture<WorkspaceGuidelinesPage>;
  let page: GuidelinesPageApi;
  const items = signal<Guideline[]>([]);
  const isLoading = signal(false);
  const loadError = signal<string | null>(null);
  const hasLoaded = signal(true);
  const ensureLoaded = vi.fn();

  beforeEach(async () => {
    items.set([]);
    isLoading.set(false);
    loadError.set(null);
    hasLoaded.set(true);
    ensureLoaded.mockReset();

    await TestBed.configureTestingModule({
      imports: [WorkspaceGuidelinesPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { token: () => null, logout: vi.fn(), login: vi.fn() },
        },
        {
          provide: ProjectsService,
          useValue: { list: () => of({ items: [], page: 1, limit: 20, hasNext: false }) },
        },
        {
          provide: GuidelinesCatalogService,
          useValue: {
            guidelines: items.asReadonly(),
            isLoading: isLoading.asReadonly(),
            error: loadError.asReadonly(),
            hasLoaded: hasLoaded.asReadonly(),
            ensureLoaded,
            reload: () => of([]),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkspaceGuidelinesPage);
    page = fixture.componentInstance as unknown as GuidelinesPageApi;
    fixture.detectChanges();
  });

  it('shows an empty state when the catalog has no guidelines', () => {
    expect(ensureLoaded).toHaveBeenCalled();
    expect(page.guidelines()).toEqual([]);
    expect(page.selectedGuideline()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No guidelines yet');
    expect(fixture.nativeElement.textContent).toContain(
      'Administrators have not published any API design guidelines',
    );
  });

  it('shows a guideline published by the admin', () => {
    items.set([
      {
        id: '11111111-1111-4111-8111-111111111111',
        title: 'Rate limiting',
        content: 'Document `Retry-After` on 429 responses.',
        position: 0,
        createdAt: '2026-08-26T10:00:00.000Z',
        updatedAt: '2026-08-26T10:00:00.000Z',
      },
    ]);
    fixture.detectChanges();

    expect(page.guidelines()[0]?.title).toBe('Rate limiting');

    page.selectGuideline(page.guidelines()[0]!);
    fixture.detectChanges();

    expect(page.selectedGuideline()?.title).toBe('Rate limiting');
    expect(fixture.nativeElement.textContent).toContain('Retry-After');
  });
});
