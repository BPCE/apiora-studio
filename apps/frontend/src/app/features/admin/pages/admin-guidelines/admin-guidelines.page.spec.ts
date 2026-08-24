import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';

import { GUIDELINES_STORAGE_KEY } from '../../../../core/guidelines/guideline.types';
import { AdminGuidelinesPage } from './admin-guidelines.page';

type AdminGuidelinesTestApi = {
  form: FormGroup;
  submit(): void;
  startEdit(guideline: { id: string; title: string; content: string }): void;
  guidelines(): Array<{ id: string; title: string; content: string }>;
  isEditing(): boolean;
  feedback(): { text: string; ok: boolean } | null;
};

describe('AdminGuidelinesPage', () => {
  let fixture: ComponentFixture<AdminGuidelinesPage>;
  let page: AdminGuidelinesTestApi;

  beforeEach(async () => {
    globalThis.localStorage?.removeItem(GUIDELINES_STORAGE_KEY);

    await TestBed.configureTestingModule({
      imports: [AdminGuidelinesPage],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminGuidelinesPage);
    page = fixture.componentInstance as unknown as AdminGuidelinesTestApi;
    fixture.detectChanges();
  });

  afterEach(() => {
    globalThis.localStorage?.removeItem(GUIDELINES_STORAGE_KEY);
  });

  it('seeds default guidelines and can create another', () => {
    expect(page.guidelines().length).toBeGreaterThan(0);

    page.form.patchValue({
      title: 'Rate limiting',
      content: 'Document `Retry-After` on 429 responses.',
    });
    page.submit();
    fixture.detectChanges();

    expect(page.guidelines().some((item) => item.title === 'Rate limiting')).toBe(true);
    expect(page.guidelines()[0]?.title).toBe('Rate limiting');
    expect(page.feedback()?.ok).toBe(true);
    expect(page.form.getRawValue().title).toBe('');
  });

  it('can sort the table by title', () => {
    const api = fixture.componentInstance as unknown as AdminGuidelinesTestApi & {
      sortBy(): string;
      onSortChange(event: Event): void;
    };

    api.onSortChange({ target: { value: 'title-asc' } } as unknown as Event);
    fixture.detectChanges();

    const titles = page.guidelines().map((item) => item.title);
    expect(api.sortBy()).toBe('title-asc');
    expect(titles).toEqual([...titles].sort((left, right) => left.localeCompare(right)));
  });

  it('opens a read-only drawer on the selected row and can move to the next guideline', () => {
    const api = fixture.componentInstance as unknown as AdminGuidelinesTestApi & {
      openDrawer(guideline: { id: string; title: string; content: string }): void;
      showNext(): void;
      editSelected(): void;
      closeDrawer(): void;
      selectedId(): string | null;
      drawerOpen(): boolean;
    };

    const first = page.guidelines()[0];
    const second = page.guidelines()[1];
    expect(first && second).toBeTruthy();
    if (!first || !second) {
      return;
    }

    api.openDrawer(first);
    fixture.detectChanges();

    expect(api.drawerOpen()).toBe(true);
    expect(api.selectedId()).toBe(first.id);

    api.showNext();
    fixture.detectChanges();
    expect(api.selectedId()).toBe(second.id);

    api.editSelected();
    fixture.detectChanges();
    expect(api.drawerOpen()).toBe(false);
    expect(page.isEditing()).toBe(true);
    expect(page.form.getRawValue().title).toBe(second.title);
  });

  it('deletes a guideline after the title is confirmed', () => {
    const first = page.guidelines()[0];
    expect(first).toBeTruthy();
    if (!first) {
      return;
    }

    const remaining = page.guidelines().length - 1;
    const api = fixture.componentInstance as unknown as AdminGuidelinesTestApi & {
      openDeleteModal(guideline: { id: string; title: string; content: string }): void;
      confirmDelete(): void;
      deleteConfirmControl: { setValue(value: string): void };
      onDeleteConfirmInput(): void;
    };

    api.openDeleteModal(first);
    api.deleteConfirmControl.setValue(first.title);
    api.onDeleteConfirmInput();
    api.confirmDelete();
    fixture.detectChanges();

    expect(page.guidelines().length).toBe(remaining);
    expect(page.guidelines().some((item) => item.id === first.id)).toBe(false);
    expect(page.feedback()?.text).toBe('Guideline deleted.');
  });
});
