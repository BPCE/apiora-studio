import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import {
  EmptyStateComponent,
  FieldComponent,
  InputComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  TextareaComponent,
  ToastService,
} from '@apiora/angular-ui';

import { AdminConfirmDeleteComponent } from '../../components/admin-confirm-delete/admin-confirm-delete.component';
import {
  GuidelineMarkdownImportModalComponent,
  type GuidelineMarkdownImportResult,
} from '../../components/guideline-markdown-import-modal/guideline-markdown-import-modal.component';
import { titleFromMarkdownFileName } from '../../components/guideline-markdown-import-modal/guideline-markdown-import.util';

import {
  resolveAdminDeleteError,
} from '../../shared/admin-delete.util';
import {
  ADMIN_PAGE_SIZES,
  adminShowingRange,
  adminTotalPages,
  adminVisiblePages,
  clampAdminPage,
  compareByDate,
  compareByName,
  isAdminPageSize,
  sliceAdminPage,
  toggleAdminSort,
  type AdminPageSize,
  type AdminSortDir,
} from '../../shared/admin-list-query.util';

import { GuidelinesCatalogService } from '../../../../core/guidelines/guidelines-catalog.service';
import {
  GUIDELINE_TITLE_MAX,
  type Guideline,
} from '../../../../core/guidelines/guideline.types';
import {
  filterGuidelines,
  guidelineLastActivity,
  sortGuidelinesByPosition,
  truncateGuidelinePreview,
} from '../../../../core/guidelines/guidelines-catalog.util';
import { GuidelineMermaidDirective } from '../../../../core/guidelines/guideline-mermaid.directive';
import { renderGuidelineMarkdown } from '../../../../core/guidelines/render-guideline-markdown';

type GuidelineSortKey = 'position' | 'title' | 'updatedAt';

@Component({
  selector: 'app-admin-guidelines-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    FieldComponent,
    InputComponent,
    TextareaComponent,
    EmptyStateComponent,
    GuidelineMermaidDirective,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    AdminConfirmDeleteComponent,
    GuidelineMarkdownImportModalComponent,
  ],
  templateUrl: './admin-guidelines.page.html',
  styleUrl: './admin-guidelines.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminGuidelinesPage implements OnInit {
  private readonly catalog = inject(GuidelinesCatalogService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);

  protected readonly titleMax = GUIDELINE_TITLE_MAX;
  protected readonly showValidation = signal(false);
  protected readonly feedback = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly editingId = signal<string | null>(null);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly editorOpen = signal(false);
  protected readonly editorExpanded = signal(false);
  protected readonly drawerExpanded = signal(false);
  protected readonly importModalOpen = signal(false);
  protected readonly importing = signal(false);
  protected readonly deleteModalOpen = signal(false);
  protected readonly guidelineToDelete = signal<Guideline | null>(null);
  protected readonly saving = signal(false);
  protected readonly reordering = signal(false);

  protected readonly searchQuery = signal('');
  protected readonly sortKey = signal<GuidelineSortKey>('position');
  protected readonly sortDir = signal<AdminSortDir>('asc');
  protected readonly page = signal(1);
  protected readonly pageSize = signal<AdminPageSize>(10);
  protected readonly pageSizes = ADMIN_PAGE_SIZES;
  protected readonly allGuidelines = computed(() => this.catalog.guidelines());
  protected readonly canDragReorder = computed(
    () =>
      this.allGuidelines().length >= 2 &&
      this.searchQuery().trim().length === 0 &&
      this.sortKey() === 'position',
  );
  protected readonly guidelines = computed(() => {
    const filtered = filterGuidelines(this.allGuidelines(), this.searchQuery());
    const key = this.sortKey();
    const dir = this.sortDir();
    if (key === 'position') {
      const ordered = sortGuidelinesByPosition(filtered);
      return dir === 'asc' ? ordered : [...ordered].reverse();
    }
    return [...filtered].sort((left, right) => {
      if (key === 'title') {
        return compareByName(left.title, right.title, dir);
      }
      return compareByDate(guidelineLastActivity(left), guidelineLastActivity(right), dir);
    });
  });
  protected readonly totalPages = computed(() =>
    adminTotalPages(this.guidelines().length, this.pageSize()),
  );
  protected readonly currentPage = computed(() =>
    clampAdminPage(this.page(), this.guidelines().length, this.pageSize()),
  );
  protected readonly pagedGuidelines = computed(() =>
    sliceAdminPage(this.guidelines(), this.currentPage(), this.pageSize()),
  );
  protected readonly showingRange = computed(() =>
    adminShowingRange(this.currentPage(), this.pageSize(), this.guidelines().length),
  );
  protected readonly visiblePages = computed(() =>
    adminVisiblePages(this.currentPage(), this.totalPages()),
  );
  protected readonly isEditing = computed(() => this.editingId() !== null);
  protected readonly selectedGuideline = computed(() => {
    const id = this.selectedId();
    if (!id) {
      return null;
    }
    return this.guidelines().find((item) => item.id === id) ?? null;
  });
  protected readonly selectedIndex = computed(() => {
    const id = this.selectedId();
    if (!id) {
      return -1;
    }
    return this.guidelines().findIndex((item) => item.id === id);
  });
  protected readonly drawerOpen = computed(() => this.selectedGuideline() !== null);
  protected readonly canShowPrevious = computed(() => this.selectedIndex() > 0);
  protected readonly canShowNext = computed(
    () => this.selectedIndex() >= 0 && this.selectedIndex() < this.guidelines().length - 1,
  );
  protected readonly selectedHtml = computed<SafeHtml>(() => {
    const guideline = this.selectedGuideline();
    if (!guideline) {
      return this.sanitizer.bypassSecurityTrustHtml('');
    }
    return this.sanitizer.bypassSecurityTrustHtml(renderGuidelineMarkdown(guideline.content));
  });

  protected readonly form = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(GUIDELINE_TITLE_MAX)],
    }),
    content: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  ngOnInit(): void {
    this.catalog.ensureLoaded();
  }

  protected preview(content: string): string {
    return truncateGuidelinePreview(content);
  }

  protected lastLabel(guideline: Guideline): string {
    const date = new Date(guidelineLastActivity(guideline));
    if (Number.isNaN(date.getTime())) {
      return '—';
    }
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  }

  protected onSearchInput(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
    this.page.set(1);
  }

  protected onPageSizeChange(event: Event): void {
    const value = Number((event.target as HTMLSelectElement).value);
    if (isAdminPageSize(value)) {
      this.pageSize.set(value);
      this.page.set(1);
    }
  }

  protected goToPage(page: number): void {
    this.page.set(clampAdminPage(page, this.guidelines().length, this.pageSize()));
  }

  protected toggleSort(key: GuidelineSortKey): void {
    const next = toggleAdminSort(
      this.sortKey(),
      this.sortDir(),
      key,
      key === 'updatedAt' ? 'desc' : 'asc',
    );
    this.sortKey.set(next.key);
    this.sortDir.set(next.dir);
    this.page.set(1);
  }

  protected sortAria(key: GuidelineSortKey): 'ascending' | 'descending' | 'none' {
    if (this.sortKey() !== key) {
      return 'none';
    }
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  protected isSelected(id: string): boolean {
    return this.selectedId() === id;
  }

  protected useCatalogueOrder(): void {
    this.sortKey.set('position');
    this.sortDir.set('asc');
    this.searchQuery.set('');
    this.page.set(1);
  }

  protected onTableDrop(event: CdkDragDrop<Guideline[]>): void {
    if (!this.canDragReorder() || this.reordering() || event.previousIndex === event.currentIndex) {
      return;
    }
    const ordered = sortGuidelinesByPosition(this.allGuidelines());
    const offset = (this.currentPage() - 1) * this.pageSize();
    const from = offset + event.previousIndex;
    const to = offset + event.currentIndex;
    if (from < 0 || to < 0 || from >= ordered.length || to >= ordered.length) {
      return;
    }
    moveItemInArray(ordered, from, to);
    this.persistReorder(ordered);
  }

  private persistReorder(ordered: Guideline[]): void {
    this.reordering.set(true);
    this.catalog
      .reorder(ordered.map((item) => item.id))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        this.reordering.set(false);
        if (!result.ok) {
          this.toast.show(result.message, { variant: 'danger' });
          return;
        }
        this.toast.show('Guideline order updated.', { variant: 'success' });
      });
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.form.reset({ title: '', content: '' });
    this.showValidation.set(false);
    this.feedback.set(null);
    this.editorExpanded.set(false);
    this.editorOpen.set(true);
  }

  protected closeEditor(): void {
    if (this.saving() || this.importModalOpen()) {
      return;
    }
    this.editorOpen.set(false);
    this.editorExpanded.set(false);
    this.editingId.set(null);
    this.form.reset({ title: '', content: '' });
    this.showValidation.set(false);
    this.feedback.set(null);
  }

  protected toggleEditorExpanded(): void {
    this.editorExpanded.update((value) => !value);
  }

  protected toggleDrawerExpanded(): void {
    this.drawerExpanded.update((value) => !value);
  }

  protected readonly editorModalSize = computed<'xl' | 'full'>(() =>
    this.editorExpanded() ? 'full' : 'xl',
  );
  protected readonly drawerModalSize = computed<'xl' | 'full'>(() =>
    this.drawerExpanded() ? 'full' : 'xl',
  );

  protected openImportFromEditor(): void {
    if (this.saving() || this.importing()) {
      return;
    }
    this.editorOpen.set(false);
    this.importModalOpen.set(true);
  }

  protected closeImportModal(): void {
    if (this.importing()) {
      return;
    }
    this.importModalOpen.set(false);
    this.editorOpen.set(true);
  }

  protected applyMarkdownImport(result: GuidelineMarkdownImportResult): void {
    const content = result.content.trim();
    if (!content || this.importing()) {
      return;
    }

    const title =
      titleFromMarkdownFileName(result.fileName).slice(0, GUIDELINE_TITLE_MAX) || 'Imported guideline';

    this.importing.set(true);
    this.catalog
      .create({ title, content })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((createResult) => {
        this.importing.set(false);
        if (!createResult.ok) {
          this.toast.show(createResult.message, { variant: 'danger' });
          return;
        }

        this.importModalOpen.set(false);
        this.editorOpen.set(false);
        this.editorExpanded.set(false);
        this.editingId.set(null);
        this.form.reset({ title: '', content: '' });
        this.showValidation.set(false);
        this.feedback.set(null);
        this.toast.show(`Imported "${createResult.item.title}".`, { variant: 'success' });
      });
  }

  protected openDrawer(guideline: Guideline): void {
    this.drawerExpanded.set(false);
    this.selectedId.set(guideline.id);
  }

  protected onRowKeydown(event: KeyboardEvent, guideline: Guideline): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openDrawer(guideline);
    }
  }

  protected closeDrawer(): void {
    this.selectedId.set(null);
    this.drawerExpanded.set(false);
  }

  protected showPrevious(): void {
    const index = this.selectedIndex();
    if (index <= 0) {
      return;
    }
    const previous = this.guidelines()[index - 1];
    if (previous) {
      this.selectedId.set(previous.id);
    }
  }

  protected showNext(): void {
    const items = this.guidelines();
    const index = this.selectedIndex();
    if (index < 0 || index >= items.length - 1) {
      return;
    }
    const next = items[index + 1];
    if (next) {
      this.selectedId.set(next.id);
    }
  }

  protected editSelected(): void {
    const guideline = this.selectedGuideline();
    if (!guideline) {
      return;
    }
    this.startEdit(guideline);
    this.closeDrawer();
  }

  protected deleteSelected(): void {
    const guideline = this.selectedGuideline();
    if (!guideline) {
      return;
    }
    this.openDeleteModal(guideline);
  }

  protected editGuidelineFromList(event: Event, guideline: Guideline): void {
    event.stopPropagation();
    this.startEdit(guideline);
  }

  protected deleteGuidelineFromList(event: Event, guideline: Guideline): void {
    event.stopPropagation();
    this.openDeleteModal(guideline);
  }

  protected submit(): void {
    this.showValidation.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) {
      return;
    }

    const payload = this.form.getRawValue();
    const editingId = this.editingId();
    this.saving.set(true);

    const request$ = editingId
      ? this.catalog.update(editingId, payload)
      : this.catalog.create(payload);

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((result) => {
      this.saving.set(false);
      if (!result.ok) {
        this.feedback.set({ text: result.message, ok: false });
        return;
      }

      this.editingId.set(null);
      this.form.reset({ title: '', content: '' });
      this.showValidation.set(false);
      this.editorOpen.set(false);
      this.feedback.set({
        text: editingId ? 'Guideline updated.' : 'Guideline created.',
        ok: true,
      });
    });
  }

  protected startEdit(guideline: Guideline): void {
    this.editingId.set(guideline.id);
    this.form.setValue({ title: guideline.title, content: guideline.content });
    this.showValidation.set(false);
    this.feedback.set({
      text: 'Editing guideline: update title/content then save.',
      ok: true,
    });
    this.editorExpanded.set(this.drawerExpanded());
    this.editorOpen.set(true);
  }

  protected openDeleteModal(guideline: Guideline): void {
    this.guidelineToDelete.set(guideline);
    this.deleteModalOpen.set(true);
  }

  protected closeDeleteModal(): void {
    this.deleteModalOpen.set(false);
    this.guidelineToDelete.set(null);
  }

  protected confirmDelete(): void {
    const guideline = this.guidelineToDelete();
    if (!guideline || this.saving()) {
      return;
    }

    if (this.editingId() === guideline.id) {
      this.editingId.set(null);
      this.form.reset({ title: '', content: '' });
      this.showValidation.set(false);
    }

    this.saving.set(true);

    this.catalog
      .delete(guideline.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.closeDeleteModal();
          this.closeDrawer();
          this.toast.show(`Guideline "${guideline.title}" deleted.`, {
            variant: 'success',
          });
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.closeDeleteModal();
          this.toast.show(resolveAdminDeleteError(error, 'Could not delete guideline.'), {
            variant: 'danger',
          });
        },
      });
  }

  protected titleError(): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls.title;
    if (control.hasError('required')) {
      return 'Title is required.';
    }
    if (control.hasError('maxlength')) {
      return `Title must be at most ${GUIDELINE_TITLE_MAX} characters.`;
    }
    return '';
  }

  protected contentError(): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls.content;
    if (control.hasError('required')) {
      return 'Content is required.';
    }
    return '';
  }

  @HostListener('document:keydown', ['$event'])
  protected onDocumentKeydown(event: KeyboardEvent): void {
    if (this.deleteModalOpen()) {
      if (event.key === 'Escape') {
        this.closeDeleteModal();
      }
      return;
    }

    if (this.importModalOpen()) {
      if (event.key === 'Escape') {
        this.closeImportModal();
      }
      return;
    }

    if (this.editorOpen()) {
      if (event.key === 'Escape') {
        this.closeEditor();
      }
      return;
    }

    if (!this.drawerOpen()) {
      return;
    }

    if (event.key === 'Escape') {
      this.closeDrawer();
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
      return;
    }

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.showNext();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.showPrevious();
    }
  }
}
