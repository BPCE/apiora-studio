import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { ToastService } from '@apiora/angular-ui';
import type { Guideline } from '../../../../core/guidelines/guideline.types';
import { GuidelinesCatalogService } from '../../../../core/guidelines/guidelines-catalog.service';
import { AdminGuidelinesPage } from './admin-guidelines.page';

type AdminGuidelinesTestApi = {
  form: FormGroup;
  submit(): void;
  startEdit(guideline: Guideline): void;
  guidelines(): Guideline[];
  isEditing(): boolean;
  feedback(): { text: string; ok: boolean } | null;
};

describe('AdminGuidelinesPage', () => {
  let fixture: ComponentFixture<AdminGuidelinesPage>;
  let page: AdminGuidelinesTestApi;
  let toastShow: ReturnType<typeof vi.fn>;
  const items = signal<Guideline[]>([]);
  const ensureLoaded = vi.fn();
  const create = vi.fn();
  const update = vi.fn();
  const remove = vi.fn();

  beforeEach(async () => {
    items.set([]);
    toastShow = vi.fn();
    ensureLoaded.mockReset();
    create.mockReset();
    update.mockReset();
    remove.mockReset();
    create.mockImplementation((input: { title: string; content: string }) => {
      const item: Guideline = {
        id: `id-${items().length + 1}`,
        title: input.title.trim(),
        content: input.content.trim(),
        createdAt: '2026-08-26T10:00:00.000Z',
        updatedAt: '2026-08-26T10:00:00.000Z',
      };
      items.update((current) => [item, ...current]);
      return of({ ok: true as const, item });
    });
    update.mockImplementation((id: string, input: { title: string; content: string }) => {
      const item: Guideline = {
        id,
        title: input.title.trim(),
        content: input.content.trim(),
        createdAt: '2026-08-26T10:00:00.000Z',
        updatedAt: '2026-08-26T11:00:00.000Z',
      };
      items.update((current) => [item, ...current.filter((entry) => entry.id !== id)]);
      return of({ ok: true as const, item });
    });
    remove.mockImplementation((id: string) => {
      items.update((current) => current.filter((item) => item.id !== id));
      return of(undefined);
    });

    await TestBed.configureTestingModule({
      imports: [AdminGuidelinesPage],
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: GuidelinesCatalogService,
          useValue: {
            guidelines: items.asReadonly(),
            ensureLoaded,
            create,
            update,
            delete: remove,
          },
        },
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminGuidelinesPage);
    page = fixture.componentInstance as unknown as AdminGuidelinesTestApi;
    fixture.detectChanges();
  });

  const createGuideline = (title: string, content: string): void => {
    page.form.patchValue({ title, content });
    page.submit();
    fixture.detectChanges();
  };

  it('starts empty and can create a guideline', () => {
    expect(ensureLoaded).toHaveBeenCalled();
    expect(page.guidelines()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('No guideline yet');

    createGuideline('Rate limiting', 'Document `Retry-After` on 429 responses.');

    expect(page.guidelines().some((item) => item.title === 'Rate limiting')).toBe(true);
    expect(page.guidelines()[0]?.title).toBe('Rate limiting');
    expect(page.feedback()?.ok).toBe(true);
    expect(page.form.getRawValue().title).toBe('');
  });

  it('can sort the table by title', () => {
    createGuideline('Versioning', 'Use /v1.');
    createGuideline('Pagination', 'Use cursors.');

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
    createGuideline('Versioning', 'Use /v1.');
    createGuideline('Pagination', 'Use cursors.');

    const api = fixture.componentInstance as unknown as AdminGuidelinesTestApi & {
      openDrawer(guideline: Guideline): void;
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

  it('deletes a guideline after the title is confirmed and returns to the list', () => {
    createGuideline('Versioning', 'Use /v1.');
    createGuideline('Pagination', 'Use cursors.');

    const first = page.guidelines()[0];
    const second = page.guidelines()[1];
    expect(first && second).toBeTruthy();
    if (!first || !second) {
      return;
    }

    const remaining = page.guidelines().length - 1;
    const api = fixture.componentInstance as unknown as AdminGuidelinesTestApi & {
      openDrawer(guideline: Guideline): void;
      openDeleteModal(guideline: Guideline): void;
      confirmDelete(): void;
      deleteConfirmControl: { setValue(value: string): void };
      onDeleteConfirmInput(): void;
      selectedId(): string | null;
      drawerOpen(): boolean;
    };

    api.openDrawer(first);
    fixture.detectChanges();
    expect(api.drawerOpen()).toBe(true);

    api.openDeleteModal(first);
    api.deleteConfirmControl.setValue(first.title);
    api.onDeleteConfirmInput();
    api.confirmDelete();
    fixture.detectChanges();

    expect(page.guidelines().length).toBe(remaining);
    expect(page.guidelines().some((item) => item.id === first.id)).toBe(false);
    expect(api.selectedId()).toBeNull();
    expect(api.drawerOpen()).toBe(false);
    expect(api.selectedId()).not.toBe(second.id);
    expect(toastShow).toHaveBeenCalledWith(`Guideline "${first.title}" deleted.`, {
      variant: 'success',
    });
  });
});
