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
import {
  deriveGitSourceFromRawUrl,
  suggestRulesetName,
} from '../../../../core/rulesets/ruleset-git-source.util';

type DrawerMode = 'create' | 'edit';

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
  protected readonly pageFeedback = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly drawerFeedback = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly showDrawerValidation = signal(false);
  protected readonly drawerMode = signal<DrawerMode | null>(null);
  protected readonly drawerRulesetId = signal<string | null>(null);
  protected readonly savingDrawer = signal(false);
  protected readonly syncingDrawer = signal(false);
  protected readonly deleteModalOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly rulesetToDelete = signal<Ruleset | null>(null);
  protected readonly pasteHint = signal<string | null>(null);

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

  protected readonly drawerOpen = computed(() => this.drawerMode() !== null);

  protected readonly isCreateMode = computed(() => this.drawerMode() === 'create');

  protected readonly drawerForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(RULESET_NAME_MAX)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(RULESET_DESCRIPTION_MAX)],
    }),
    pasteUrl: new FormControl('', { nonNullable: true }),
    repoUrl: new FormControl('', { nonNullable: true }),
    ref: new FormControl('main', { nonNullable: true }),
    entryPath: new FormControl('', { nonNullable: true }),
  });

  ngOnInit(): void {
    this.catalog.ensureLoaded();
  }

  protected sourceLabel(source: Ruleset['source']): string {
    return source === 'builtin' ? 'builtin' : 'from git';
  }

  protected lastLabel(ruleset: Ruleset): string {
    const syncedAt = ruleset.git?.syncedAt;
    const date = new Date(syncedAt ?? ruleset.updatedAt);
    if (Number.isNaN(date.getTime())) {
      return '—';
    }
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  }

  protected shortSha(ruleset: Ruleset): string {
    const sha = ruleset.git?.commitSha;
    if (!sha) {
      return '—';
    }
    return sha.slice(0, 7);
  }

  protected canSync(ruleset: Ruleset): boolean {
    return Boolean(ruleset.git?.repoUrl && ruleset.git.ref);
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

  protected openCreateDrawer(): void {
    this.pageFeedback.set(null);
    this.drawerFeedback.set(null);
    this.showDrawerValidation.set(false);
    this.pasteHint.set(null);
    this.drawerRulesetId.set(null);
    this.drawerMode.set('create');
    this.drawerForm.reset({
      name: '',
      description: '',
      pasteUrl: '',
      repoUrl: '',
      ref: 'main',
      entryPath: '',
    });
  }

  protected openDrawer(ruleset: Ruleset): void {
    this.pageFeedback.set(null);
    this.drawerFeedback.set(null);
    this.showDrawerValidation.set(false);
    this.pasteHint.set(null);
    this.drawerRulesetId.set(ruleset.id);
    this.drawerMode.set('edit');
    this.drawerForm.setValue({
      name: ruleset.name,
      description: ruleset.description,
      pasteUrl: '',
      repoUrl: ruleset.git?.repoUrl ?? '',
      ref: ruleset.git?.ref ?? 'main',
      entryPath: ruleset.git?.entryPath ?? '',
    });
  }

  protected onRowKeydown(event: KeyboardEvent, ruleset: Ruleset): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openDrawer(ruleset);
    }
  }

  protected closeDrawer(): void {
    this.drawerMode.set(null);
    this.drawerRulesetId.set(null);
    this.drawerFeedback.set(null);
    this.showDrawerValidation.set(false);
    this.pasteHint.set(null);
  }

  protected closeDrawerOverlay(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeDrawer();
    }
  }

  protected applyPasteUrl(): void {
    const raw = this.drawerForm.controls.pasteUrl.value.trim();
    if (!raw) {
      this.pasteHint.set(null);
      return;
    }

    const derived = deriveGitSourceFromRawUrl(raw);
    if (!derived) {
      this.pasteHint.set(
        'Could not parse this URL. Use a GitHub raw file URL, or fill the Git fields below.',
      );
      return;
    }

    this.drawerForm.patchValue({
      repoUrl: derived.repoUrl,
      ref: derived.ref,
      entryPath: derived.entryPath ?? '',
      pasteUrl: '',
    });

    if (derived.entryPath && !this.drawerForm.controls.name.value.trim()) {
      this.drawerForm.controls.name.setValue(suggestRulesetName(derived.entryPath));
    }

    this.pasteHint.set(
      derived.entryPath
        ? `Detected ${derived.ref} · ${derived.entryPath}`
        : `Detected ${derived.ref} (entry path will be auto-detected on import)`,
    );
  }

  protected submitDrawer(): void {
    if (this.savingDrawer()) {
      return;
    }

    this.showDrawerValidation.set(true);
    this.drawerForm.markAllAsTouched();
    if (this.drawerForm.invalid) {
      return;
    }

    const values = this.drawerForm.getRawValue();
    if (!values.repoUrl.trim()) {
      this.drawerFeedback.set({
        text: 'Repository URL is required.',
        ok: false,
      });
      return;
    }

    this.savingDrawer.set(true);
    this.drawerFeedback.set(null);

    const payload = {
      name: values.name,
      description: values.description,
      repoUrl: values.repoUrl,
      ref: values.ref,
      entryPath: values.entryPath,
      sourceUrl: '',
    };

    if (this.isCreateMode()) {
      this.catalog
        .create(payload)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((result) => {
          this.savingDrawer.set(false);
          if (!result.ok) {
            this.drawerFeedback.set({ text: result.message, ok: false });
            return;
          }
          this.closeDrawer();
          this.pageFeedback.set({ text: 'Ruleset added.', ok: true });
        });
      return;
    }

    const ruleset = this.drawerRuleset();
    if (!ruleset) {
      this.savingDrawer.set(false);
      return;
    }

    this.catalog
      .update(ruleset.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        this.savingDrawer.set(false);
        if (!result.ok) {
          this.drawerFeedback.set({ text: result.message, ok: false });
          return;
        }
        this.drawerFeedback.set({ text: 'Ruleset updated.', ok: true });
        this.showDrawerValidation.set(false);
        this.drawerForm.patchValue({
          repoUrl: result.item.git?.repoUrl ?? '',
          ref: result.item.git?.ref ?? 'main',
          entryPath: result.item.git?.entryPath ?? '',
          pasteUrl: '',
        });
      });
  }

  protected syncDrawer(): void {
    const ruleset = this.drawerRuleset();
    if (!ruleset || !this.canSync(ruleset) || this.syncingDrawer()) {
      return;
    }

    this.syncingDrawer.set(true);
    this.drawerFeedback.set(null);

    this.catalog
      .sync(ruleset.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        this.syncingDrawer.set(false);
        if (!result.ok) {
          this.drawerFeedback.set({ text: result.message, ok: false });
          return;
        }
        this.drawerFeedback.set({ text: 'Ruleset synced from Git.', ok: true });
        this.drawerForm.patchValue({
          repoUrl: result.item.git?.repoUrl ?? '',
          ref: result.item.git?.ref ?? 'main',
          entryPath: result.item.git?.entryPath ?? '',
        });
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
      this.pageFeedback.set({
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
          this.pageFeedback.set({ text: 'Ruleset deleted.', ok: true });
        },
        error: () => {
          this.deleting.set(false);
          this.pageFeedback.set({ text: 'Unable to delete ruleset.', ok: false });
          this.closeDeleteModal();
        },
      });
  }
}
