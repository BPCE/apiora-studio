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
  adminDeleteHint,
  resolveAdminDeleteError,
} from '../../shared/admin-delete.util';

import { GuidelinesCatalogService } from '../../../../core/guidelines/guidelines-catalog.service';
import {
  GUIDELINE_CONTENT_MAX,
  GUIDELINE_TITLE_MAX,
  type Guideline,
} from '../../../../core/guidelines/guideline.types';
import {
  guidelineLastActivity,
  sortGuidelines,
  truncateGuidelinePreview,
  type GuidelineSort,
} from '../../../../core/guidelines/guidelines-catalog.util';
import { GuidelineMermaidDirective } from '../../../../core/guidelines/guideline-mermaid.directive';
import { renderGuidelineMarkdown } from '../../../../core/guidelines/render-guideline-markdown';

@Component({
  selector: 'app-admin-guidelines-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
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
  protected readonly contentMax = GUIDELINE_CONTENT_MAX;
  protected readonly showValidation = signal(false);
  protected readonly feedback = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly editingId = signal<string | null>(null);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly editorOpen = signal(false);
  protected readonly deleteModalOpen = signal(false);
  protected readonly guidelineToDelete = signal<Guideline | null>(null);
  private readonly deleteConfirmRevision = signal(0);
  protected readonly saving = signal(false);

  protected readonly sortBy = signal<GuidelineSort>('recent');
  protected readonly guidelines = computed(() =>
    sortGuidelines(this.catalog.guidelines(), this.sortBy()),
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
      validators: [Validators.required, Validators.maxLength(GUIDELINE_CONTENT_MAX)],
    }),
  });

  protected readonly deleteConfirmControl = new FormControl('', {
    nonNullable: true,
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

  protected onSortChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'recent' || value === 'title-asc' || value === 'title-desc') {
      this.sortBy.set(value);
    }
  }

  protected isSelected(id: string): boolean {
    return this.selectedId() === id;
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.form.reset();
    this.showValidation.set(false);
    this.feedback.set(null);
    this.editorOpen.set(true);
  }

  protected closeEditor(): void {
    if (this.saving()) {
      return;
    }
    this.editorOpen.set(false);
    this.editingId.set(null);
    this.form.reset();
    this.showValidation.set(false);
    this.feedback.set(null);
  }

  protected openDrawer(guideline: Guideline): void {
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
      this.form.reset();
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
    this.editorOpen.set(true);
  }

  protected openDeleteModal(guideline: Guideline): void {
    this.guidelineToDelete.set(guideline);
    this.deleteConfirmControl.reset('');
    this.deleteConfirmRevision.set(0);
    this.deleteModalOpen.set(true);
  }

  protected closeDeleteModal(): void {
    this.deleteModalOpen.set(false);
    this.guidelineToDelete.set(null);
    this.deleteConfirmControl.reset('');
    this.deleteConfirmRevision.set(0);
  }

  protected canConfirmDelete(): boolean {
    this.deleteConfirmRevision();
    const guideline = this.guidelineToDelete();
    if (!guideline) {
      return false;
    }
    return this.deleteConfirmControl.value.trim() === guideline.title;
  }

  protected deleteHint(): string {
    return adminDeleteHint(this.canConfirmDelete(), 'title');
  }

  protected onDeleteConfirmInput(): void {
    this.deleteConfirmRevision.update((revision) => revision + 1);
  }

  protected confirmDelete(): void {
    const guideline = this.guidelineToDelete();
    if (!guideline || !this.canConfirmDelete() || this.saving()) {
      return;
    }

    if (this.editingId() === guideline.id) {
      this.editingId.set(null);
      this.form.reset();
      this.showValidation.set(false);
    }

    const items = this.guidelines();
    const index = items.findIndex((item) => item.id === guideline.id);
    const wasSelected = this.selectedId() === guideline.id;
    this.saving.set(true);

    this.catalog
      .delete(guideline.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.closeDeleteModal();
          this.toast.show(`Guideline "${guideline.title}" deleted.`, {
            variant: 'success',
          });

          if (!wasSelected) {
            return;
          }

          const remaining = this.guidelines();
          if (remaining.length === 0) {
            this.closeDrawer();
            return;
          }
          const next = remaining[Math.min(Math.max(index, 0), remaining.length - 1)];
          if (next) {
            this.selectedId.set(next.id);
          }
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
    if (control.hasError('maxlength')) {
      return `Content must be at most ${GUIDELINE_CONTENT_MAX} characters.`;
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
