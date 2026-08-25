import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../core/auth/services/auth.service';
import {
  GUIDELINES_REVISION_KEY,
  GUIDELINES_STORAGE_KEY,
} from '../../../../core/guidelines/guideline.types';
import { GuidelinesCatalogService } from '../../../../core/guidelines/guidelines-catalog.service';
import { ProjectsService } from '../../../projects/services/projects.service';
import { WorkspaceGuidelinesPage } from './workspace-guidelines.page';

type GuidelinesPageApi = {
  guidelines(): Array<{ id: string; title: string; content: string }>;
  selectedGuideline(): { id: string; title: string; content: string } | null;
  selectGuideline(guideline: { id: string; title: string; content: string }): void;
};

const clearGuidelinesStorage = (): void => {
  globalThis.localStorage?.removeItem(GUIDELINES_STORAGE_KEY);
  globalThis.localStorage?.removeItem(GUIDELINES_REVISION_KEY);
};

describe('WorkspaceGuidelinesPage', () => {
  let fixture: ComponentFixture<WorkspaceGuidelinesPage>;
  let page: GuidelinesPageApi;
  let catalog: GuidelinesCatalogService;

  beforeEach(async () => {
    clearGuidelinesStorage();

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
      ],
    }).compileComponents();

    catalog = TestBed.inject(GuidelinesCatalogService);
    fixture = TestBed.createComponent(WorkspaceGuidelinesPage);
    page = fixture.componentInstance as unknown as GuidelinesPageApi;
    fixture.detectChanges();
  });

  afterEach(() => {
    clearGuidelinesStorage();
  });

  it('shows an empty state when the catalog has no guidelines', () => {
    expect(page.guidelines()).toEqual([]);
    expect(page.selectedGuideline()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No guidelines yet');
    expect(fixture.nativeElement.textContent).toContain(
      'Administrators have not published any API design guidelines',
    );
  });

  it('shows a guideline created in the admin catalog', () => {
    catalog.create({
      title: 'Rate limiting',
      content: 'Document `Retry-After` on 429 responses.',
    });
    fixture.detectChanges();

    expect(page.guidelines()[0]?.title).toBe('Rate limiting');

    page.selectGuideline(page.guidelines()[0]!);
    fixture.detectChanges();

    expect(page.selectedGuideline()?.title).toBe('Rate limiting');
    expect(fixture.nativeElement.textContent).toContain('Retry-After');
  });
});
