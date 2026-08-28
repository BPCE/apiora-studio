import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  EmptyStateComponent,
  FieldComponent,
  InputComponent,
  SpinnerComponent,
} from '@apiora/angular-ui';

import { RulesetsCatalogService } from '../../../../core/rulesets/rulesets-catalog.service';
import {
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
  type Ruleset,
} from '../../../../core/rulesets/ruleset.types';

@Component({
  selector: 'app-admin-rulesets-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FieldComponent,
    InputComponent,
    EmptyStateComponent,
    SpinnerComponent,
  ],
  templateUrl: './admin-rulesets.page.html',
  styleUrl: './admin-rulesets.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminRulesetsPage implements OnInit {
  private readonly catalog = inject(RulesetsCatalogService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly nameMax = RULESET_NAME_MAX;
  protected readonly descriptionMax = RULESET_DESCRIPTION_MAX;
  protected readonly importFeedback = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly drawerFeedback = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly showImportValidation = signal(false);
  protected readonly showDrawerValidation = signal(false);
  protected readonly drawerRulesetId = signal<string | null>(null);
  protected readonly importing = signal(false);
  protected readonly savingDrawer = signal(false);
  protected readonly deleteModalOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly rulesetToDelete = signal<Ruleset | null>(null);

  private readonly deleteConfirmRevision = signal(0);

  protected readonly deleteConfirmControl = new FormControl('', {
    nonNullable: true,
  });

  protected readonly rulesets = this.catalog.rulesets;
  protected readonly isLoading = this.catalog.isLoading;
  protected readonly loadError = this.catalog.error;

  protected readonly drawerRuleset = computed(() => {
    const id = this.drawerRulesetId();
    if (!id) {
      return null;
    }
    return this.rulesets().find((item) => item.id === id) ?? null;
  });

  protected readonly drawerOpen = computed(() => this.drawerRuleset() !== null);

  protected readonly importForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(RULESET_NAME_MAX)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(RULESET_DESCRIPTION_MAX)],
    }),
    sourceUrl: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    ref: new FormControl('main', { nonNullable: true }),
  });

  protected readonly drawerForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(RULESET_NAME_MAX)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(RULESET_DESCRIPTION_MAX)],
    }),
    sourceUrl: new FormControl('', { nonNullable: true }),
    ref: new FormControl('main', { nonNullable: true }),
  });

  ngOnInit(): void {
    this.catalog.ensureLoaded();
  }

  protected sourceLabel(source: Ruleset['source']): string {
    return source === 'builtin' ? 'builtin' : 'from git';
  }

  protected lastLabel(ruleset: Ruleset): string {
    const date = new Date(ruleset.updatedAt);
    if (Number.isNaN(date.getTime())) {
      return '—';
    }
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  }

  protected importNameError(): string {
    if (!this.showImportValidation()) {
      return '';
    }
    const control = this.importForm.controls.name;
    if (control.hasError('required')) {
      return 'Name is required.';
    }
    if (control.hasError('maxlength')) {
      return `Max ${this.nameMax} characters.`;
    }
    return '';
  }

  protected importSourceUrlError(): string {
    if (!this.showImportValidation()) {
      return '';
    }
    if (this.importForm.controls.sourceUrl.hasError('required')) {
      return 'Git URL is required.';
    }
    return '';
  }

  protected drawerNameError(): string {
    if (!this.showDrawerValidation()) {
      return '';
    }
    const control = this.drawerForm.controls.name;
    if (control.hasError('required')) {
      return 'Name is required.';
    }
    if (control.hasError('maxlength')) {
      return `Max ${this.nameMax} characters.`;
    }
    return '';
  }

  protected submitImport(): void {
    this.showImportValidation.set(true);
    this.importForm.markAllAsTouched();
    if (this.importForm.invalid || this.importing()) {
      return;
    }

    this.importing.set(true);
    this.importFeedback.set(null);

    this.catalog
      .create(this.importForm.getRawValue())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        this.importing.set(false);
        if (!result.ok) {
          this.importFeedback.set({ text: result.message, ok: false });
          return;
        }
        this.importFeedback.set({ text: 'Ruleset added.', ok: true });
        this.importForm.reset({ name: '', description: '', sourceUrl: '', ref: 'main' });
        this.showImportValidation.set(false);
      });
  }

  protected openDrawer(ruleset: Ruleset): void {
    this.drawerFeedback.set(null);
    this.showDrawerValidation.set(false);
    this.drawerRulesetId.set(ruleset.id);
    this.drawerForm.setValue({
      name: ruleset.name,
      description: ruleset.description,
      sourceUrl: '',
      ref: 'main',
    });
  }

  protected onRowKeydown(event: KeyboardEvent, ruleset: Ruleset): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openDrawer(ruleset);
    }
  }

  protected closeDrawer(): void {
    this.drawerRulesetId.set(null);
    this.drawerFeedback.set(null);
    this.showDrawerValidation.set(false);
  }

  protected closeDrawerOverlay(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeDrawer();
    }
  }

  protected submitDrawer(): void {
    const ruleset = this.drawerRuleset();
    if (!ruleset || this.savingDrawer()) {
      return;
    }

    this.showDrawerValidation.set(true);
    this.drawerForm.markAllAsTouched();
    if (this.drawerForm.invalid) {
      return;
    }

    this.savingDrawer.set(true);
    this.drawerFeedback.set(null);

    this.catalog
      .update(ruleset.id, this.drawerForm.getRawValue())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        this.savingDrawer.set(false);
        if (!result.ok) {
          this.drawerFeedback.set({ text: result.message, ok: false });
          return;
        }
        this.drawerFeedback.set({ text: 'Ruleset updated.', ok: true });
        this.showDrawerValidation.set(false);
      });
  }

  protected askDeleteFromDrawer(): void {
    const ruleset = this.drawerRuleset();
    if (!ruleset) {
      return;
    }
    this.askDelete(ruleset);
  }

  protected askDelete(ruleset: Ruleset): void {
    if (ruleset.isPlatformDefault) {
      this.importFeedback.set({
        text: 'The platform default ruleset cannot be deleted.',
        ok: false,
      });
      return;
    }
    this.deleteConfirmControl.reset('');
    this.deleteConfirmRevision.set(0);
    this.rulesetToDelete.set(ruleset);
    this.deleteModalOpen.set(true);
  }

  protected closeDeleteModal(): void {
    this.deleteModalOpen.set(false);
    this.rulesetToDelete.set(null);
    this.deleteConfirmControl.reset('');
    this.deleteConfirmRevision.set(0);
  }

  protected closeDeleteOverlay(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeDeleteModal();
    }
  }

  protected onOverlaySpace(event: Event, which: 'drawer' | 'delete'): void {
    event.preventDefault();
    if (which === 'drawer') {
      this.closeDrawer();
      return;
    }
    this.closeDeleteModal();
  }

  protected onDeleteConfirmInput(): void {
    this.deleteConfirmRevision.update((value) => value + 1);
  }

  protected canConfirmDelete(): boolean {
    this.deleteConfirmRevision();
    const target = this.rulesetToDelete();
    if (!target) {
      return false;
    }
    return this.deleteConfirmControl.value.trim() === target.name;
  }

  protected deleteHint(): string {
    return this.canConfirmDelete()
      ? 'Name matches. You can delete this ruleset.'
      : 'Type the exact ruleset name to enable deletion.';
  }

  protected confirmDelete(): void {
    const target = this.rulesetToDelete();
    if (!target || !this.canConfirmDelete() || this.deleting()) {
      return;
    }

    this.deleting.set(true);
    this.catalog
      .delete(target.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleting.set(false);
          if (this.drawerRulesetId() === target.id) {
            this.closeDrawer();
          }
          this.closeDeleteModal();
          this.importFeedback.set({ text: 'Ruleset deleted.', ok: true });
        },
        error: () => {
          this.deleting.set(false);
          this.importFeedback.set({ text: 'Unable to delete ruleset.', ok: false });
          this.closeDeleteModal();
        },
      });
  }
}
