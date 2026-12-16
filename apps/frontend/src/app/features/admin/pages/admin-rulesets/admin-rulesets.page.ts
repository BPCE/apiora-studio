import type { RulesetVersion } from '@apiora/contracts';
import { RulesetsApiService } from '../../../../core/rulesets/rulesets-api.service';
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
import {
  EmptyStateComponent,
  FieldComponent,
  InputComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  SpinnerComponent,
  ToastService,
} from '@apiora/angular-ui';
import {
  RULESET_ENTRY_PATH_MAX,
  RULESET_GIT_TOKEN_MAX,
  RULESET_REF_MAX,
  RULESET_REPO_URL_MAX,
} from '@apiora/contracts';
import { finalize } from 'rxjs';
import { AdminConfirmDeleteComponent } from '../../components/admin-confirm-delete/admin-confirm-delete.component';
import { resolveAdminDeleteError } from '../../shared/admin-delete.util';
import {
  ADMIN_PAGE_SIZES,
  adminShowingRange,
  adminTotalPages,
  adminVisiblePages,
  clampAdminPage,
  compareByDate,
  compareByName,
  isAdminPageSize,
  matchesAdminSearch,
  sliceAdminPage,
  toggleAdminSort,
  type AdminPageSize,
  type AdminSortDir,
} from '../../shared/admin-list-query.util';

import { partitionRulesetOptions } from '../../../../core/rulesets/partition-ruleset-options';
import { RulesetsCatalogService } from '../../../../core/rulesets/rulesets-catalog.service';
import {
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
  type Ruleset,
} from '../../../../core/rulesets/ruleset.types';

type DrawerMode = 'create' | 'edit';

type RulesetSourceFilter = '' | Ruleset['source'];

type RulesetSortKey = 'name' | 'syncedAt';

@Component({
  selector: 'app-admin-rulesets-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FieldComponent,
    InputComponent,
    EmptyStateComponent,
    SpinnerComponent,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    AdminConfirmDeleteComponent,
  ],
  templateUrl: './admin-rulesets.page.html',
  styleUrl: './admin-rulesets.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminRulesetsPage implements OnInit {
  private readonly catalog = inject(RulesetsCatalogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);

  protected readonly nameMax = RULESET_NAME_MAX;
  protected readonly descriptionMax = RULESET_DESCRIPTION_MAX;
  protected readonly drawerFeedback = signal<{ text: string; ok: boolean } | null>(null);
  protected readonly showDrawerValidation = signal(false);
  protected readonly drawerMode = signal<DrawerMode | null>(null);
  protected readonly drawerRulesetId = signal<string | null>(null);
  protected readonly savingDrawer = signal(false);
  protected readonly versions = signal<RulesetVersion[]>([]);
  protected readonly versionsApi = inject(RulesetsApiService);
  protected readonly syncingDrawer = signal(false);
  protected readonly deleteModalOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly rulesetToDelete = signal<Ruleset | null>(null);

  protected readonly rulesets = this.catalog.rulesets;
  protected readonly isLoading = this.catalog.isLoading;
  protected readonly loadError = this.catalog.error;
  protected readonly searchQuery = signal('');
  protected readonly sortKey = signal<RulesetSortKey>('syncedAt');
  protected readonly sortDir = signal<AdminSortDir>('desc');
  protected readonly sourceFilter = signal<RulesetSourceFilter>('');
  protected readonly page = signal(1);
  protected readonly pageSize = signal<AdminPageSize>(10);
  protected readonly pageSizes = ADMIN_PAGE_SIZES;
  protected readonly filteredRulesets = computed(() => {
    const source = this.sourceFilter();
    const query = this.searchQuery();
    const filtered = this.rulesets().filter((ruleset) => {
      if (source && ruleset.source !== source) {
        return false;
      }

      return matchesAdminSearch(`${ruleset.name} ${ruleset.description} ${ruleset.slug}`, query);
    });
    const { presets, customs } = partitionRulesetOptions(filtered);
    const key = this.sortKey();
    const dir = this.sortDir();
    const sortedCustoms = [...customs].sort((left, right) => {
      if (key === 'syncedAt') {
        return compareByDate(
          left.git?.syncedAt ?? left.updatedAt,
          right.git?.syncedAt ?? right.updatedAt,
          dir,
        );
      }

      return compareByName(left.name, right.name, dir);
    });
    return [...presets, ...sortedCustoms];
  });
  protected readonly totalPages = computed(() =>
    adminTotalPages(this.filteredRulesets().length, this.pageSize()),
  );
  protected readonly currentPage = computed(() =>
    clampAdminPage(this.page(), this.filteredRulesets().length, this.pageSize()),
  );
  protected readonly pagedRulesets = computed(() =>
    sliceAdminPage(this.filteredRulesets(), this.currentPage(), this.pageSize()),
  );
  protected readonly showingRange = computed(() =>
    adminShowingRange(this.currentPage(), this.pageSize(), this.filteredRulesets().length),
  );
  protected readonly visiblePages = computed(() =>
    adminVisiblePages(this.currentPage(), this.totalPages()),
  );

  protected readonly drawerRuleset = computed(() => {
    const id = this.drawerRulesetId();

    if (!id) {
      return null;
    }

    return this.rulesets().find((item) => item.id === id) ?? null;
  });

  protected readonly drawerOpen = computed(() => this.drawerMode() !== null);

  protected readonly isCreateMode = computed(() => this.drawerMode() === 'create');
  protected readonly drawerIsReadonly = computed(() => {
    const ruleset = this.drawerRuleset();
    return Boolean(ruleset && this.isBuiltinRuleset(ruleset));
  });
  protected readonly isDrawerBusy = computed(() => this.savingDrawer() || this.syncingDrawer());

  protected readonly drawerForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(RULESET_NAME_MAX)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(RULESET_DESCRIPTION_MAX)],
    }),
    visibility: new FormControl<'public' | 'private'>('public', {
      nonNullable: true,
    }),
    repoUrl: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.pattern(/^https:\/\/\S+$/i),
        Validators.maxLength(RULESET_REPO_URL_MAX),
      ],
    }),
    gitToken: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(RULESET_GIT_TOKEN_MAX)],
    }),
    ref: new FormControl('main', {
      nonNullable: true,
      validators: [Validators.maxLength(RULESET_REF_MAX)],
    }),
    entryPath: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(RULESET_ENTRY_PATH_MAX)],
    }),
  });

  ngOnInit(): void {
    this.catalog.ensureLoaded();
    this.drawerForm.controls.visibility.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((visibility) => {
        this.applyGitTokenValidators(visibility, this.isCreateMode());

        if (visibility === 'public') {
          this.drawerForm.controls.gitToken.setValue('');
        }
      });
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
    this.page.set(clampAdminPage(page, this.filteredRulesets().length, this.pageSize()));
  }

  protected toggleSort(key: RulesetSortKey): void {
    const next = toggleAdminSort(
      this.sortKey(),
      this.sortDir(),
      key,
      key === 'syncedAt' ? 'desc' : 'asc',
    );
    this.sortKey.set(next.key);
    this.sortDir.set(next.dir);
    this.page.set(1);
  }

  protected sortAria(key: RulesetSortKey): 'ascending' | 'descending' | 'none' {
    if (this.sortKey() !== key) {
      return 'none';
    }

    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  protected onSourceFilterChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;

    if (value === '' || value === 'builtin' || value === 'uploaded') {
      this.sourceFilter.set(value);
      this.page.set(1);
    }
  }

  protected isPrivateRepo(): boolean {
    return this.drawerForm.controls.visibility.value === 'private';
  }

  protected setVisibility(visibility: 'public' | 'private'): void {
    this.drawerForm.controls.visibility.setValue(visibility);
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

  protected canSync(ruleset: Ruleset): boolean {
    return this.isBuiltinRuleset(ruleset) || Boolean(ruleset.git?.repoUrl && ruleset.git.ref);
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

  protected drawerRepoError(): string {
    if (!this.showDrawerValidation()) {
      return '';
    }

    if (this.drawerForm.controls.repoUrl.hasError('required')) {
      return 'Repository URL is required.';
    }

    if (this.drawerForm.controls.repoUrl.hasError('maxlength')) {
      return `Repository URL must be at most ${RULESET_REPO_URL_MAX} characters.`;
    }

    if (this.drawerForm.controls.repoUrl.hasError('pattern')) {
      return 'Repository URL must use HTTPS.';
    }

    return '';
  }

  protected drawerTokenError(): string {
    if (!this.showDrawerValidation()) {
      return '';
    }

    if (this.isPrivateRepo() && this.drawerForm.controls.gitToken.hasError('required')) {
      return 'Read token is required for private repositories.';
    }

    if (this.drawerForm.controls.gitToken.hasError('maxlength')) {
      return `Read token must be at most ${RULESET_GIT_TOKEN_MAX} characters.`;
    }

    return '';
  }

  protected drawerRefError(): string {
    if (this.showDrawerValidation() && this.drawerForm.controls.ref.hasError('maxlength')) {
      return `Branch or tag must be at most ${RULESET_REF_MAX} characters.`;
    }

    return '';
  }

  protected drawerEntryPathError(): string {
    if (this.showDrawerValidation() && this.drawerForm.controls.entryPath.hasError('maxlength')) {
      return `Entry path must be at most ${RULESET_ENTRY_PATH_MAX} characters.`;
    }

    return '';
  }

  protected openCreateDrawer(): void {
    this.drawerFeedback.set(null);
    this.showDrawerValidation.set(false);
    this.drawerRulesetId.set(null);
    this.drawerMode.set('create');
    this.drawerForm.enable({ emitEvent: false });
    this.drawerForm.reset({
      name: '',
      description: '',
      visibility: 'public',
      repoUrl: '',
      gitToken: '',
      ref: 'main',
      entryPath: '',
    });
    this.applyRepoUrlValidators(true);
    this.applyGitTokenValidators('public', true);
  }

  protected openDrawer(ruleset: Ruleset): void {
    this.versions.set([]);
    this.versionsApi
      .versions(ruleset.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (versions) => {
          if (this.drawerRulesetId() === ruleset.id) this.versions.set(versions);
        },
        error: () => {
          if (this.drawerRulesetId() === ruleset.id)
            this.drawerFeedback.set({ text: 'Unable to load ruleset versions.', ok: false });
        },
      });
    this.drawerFeedback.set(null);
    this.showDrawerValidation.set(false);
    this.drawerRulesetId.set(ruleset.id);
    this.drawerMode.set('edit');
    this.drawerForm.enable({ emitEvent: false });
    this.drawerForm.setValue({
      name: ruleset.name,
      description: ruleset.description,
      visibility: 'public',
      repoUrl: ruleset.git?.repoUrl ?? '',
      gitToken: '',
      ref: ruleset.git?.ref ?? 'main',
      entryPath: ruleset.git?.entryPath ?? '',
    });
    this.applyRepoUrlValidators(Boolean(ruleset.git?.repoUrl));
    this.applyGitTokenValidators('public', false);

    if (this.isBuiltinRuleset(ruleset)) {
      this.drawerForm.disable({ emitEvent: false });
    }
  }

  protected onRowKeydown(event: KeyboardEvent, ruleset: Ruleset): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openDrawer(ruleset);
    }
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.deleteModalOpen()) {
      if (!this.deleting()) {
        this.closeDeleteModal();
      }

      return;
    }

    if (this.drawerOpen()) {
      this.closeDrawer();
    }
  }

  protected closeDrawer(force = false): void {
    if (this.isDrawerBusy() && !force) {
      return;
    }

    this.drawerMode.set(null);
    this.drawerRulesetId.set(null);
    this.drawerFeedback.set(null);
    this.showDrawerValidation.set(false);
    this.drawerForm.controls.gitToken.setValue('');
  }

  protected submitDrawer(): void {
    if (this.isDrawerBusy() || this.drawerIsReadonly()) {
      return;
    }

    this.showDrawerValidation.set(true);
    this.drawerForm.markAllAsTouched();
    const values = this.drawerForm.getRawValue();
    const ruleset = this.isCreateMode() ? null : this.drawerRuleset();

    if (!this.isCreateMode() && !ruleset) {
      return;
    }

    const reimportGit = ruleset ? this.hasGitSourceChanged(ruleset, values) : false;
    this.applyGitTokenValidators(values.visibility, this.isCreateMode());

    if (this.drawerForm.invalid) {
      return;
    }

    this.savingDrawer.set(true);
    this.drawerFeedback.set(null);

    const payload = {
      name: values.name,
      description: values.description,
      visibility: values.visibility,
      repoUrl: values.repoUrl,
      ref: values.ref,
      entryPath: values.entryPath,
      reimportGit,
      ...((this.isCreateMode() ? values.visibility === 'private' : true) && values.gitToken.trim()
        ? { gitToken: values.gitToken.trim() }
        : {}),
    };

    if (this.isCreateMode()) {
      this.catalog
        .create(payload)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => this.savingDrawer.set(false)),
        )
        .subscribe((result) => {
          if (!result.ok) {
            this.drawerFeedback.set({ text: result.message, ok: false });
            this.toast.show(result.message, { variant: 'danger' });
            return;
          }

          this.closeDrawer(true);
          this.toast.show('Ruleset added.', { variant: 'success' });
        });
      return;
    }

    if (!ruleset) {
      this.savingDrawer.set(false);
      return;
    }

    this.catalog
      .update(ruleset.id, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.savingDrawer.set(false)),
      )
      .subscribe((result) => {
        if (!result.ok) {
          this.drawerFeedback.set({ text: result.message, ok: false });
          this.toast.show(result.message, { variant: 'danger' });
          return;
        }

        this.drawerFeedback.set({ text: 'Ruleset updated.', ok: true });
        this.showDrawerValidation.set(false);
        this.drawerForm.patchValue({
          repoUrl: result.item.git?.repoUrl ?? '',
          ref: result.item.git?.ref ?? 'main',
          entryPath: result.item.git?.entryPath ?? '',
          gitToken: '',
        });
      });
  }

  protected syncDrawer(): void {
    const ruleset = this.drawerRuleset();

    if (!ruleset || !this.canSync(ruleset) || this.isDrawerBusy()) {
      return;
    }

    const gitToken = this.drawerForm.controls.gitToken.value.trim() || undefined;

    this.syncingDrawer.set(true);
    this.drawerFeedback.set(null);

    this.catalog
      .sync(ruleset.id, gitToken)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.syncingDrawer.set(false)),
      )
      .subscribe((result) => {
        if (!result.ok) {
          this.drawerFeedback.set({ text: result.message, ok: false });
          this.toast.show(result.message, { variant: 'danger' });
          return;
        }

        this.versions.update((versions) => [
          result.candidate,
          ...versions.filter((v) => v.id !== result.candidate.id),
        ]);
        this.drawerFeedback.set({
          text: 'Candidate ready. Activate it explicitly to use these rules.',
          ok: true,
        });
      });
  }

  protected activateVersion(version: RulesetVersion): void {
    if (this.isDrawerBusy()) return;

    this.syncingDrawer.set(true);
    this.versionsApi
      .promote(version.rulesetId, version.id)
      .pipe(
        finalize(() => this.syncingDrawer.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.catalog.reload().subscribe();
          this.drawerFeedback.set({
            text: 'Version activated. Lint requests are being refreshed.',
            ok: true,
          });
        },
        error: () =>
          this.drawerFeedback.set({ text: 'Unable to activate this version.', ok: false }),
      });
  }

  private applyGitTokenValidators(
    visibility: 'public' | 'private',
    requireForPrivate: boolean,
  ): void {
    const control = this.drawerForm.controls.gitToken;

    if (visibility === 'private' && requireForPrivate) {
      control.setValidators([Validators.required, Validators.maxLength(RULESET_GIT_TOKEN_MAX)]);
    } else {
      control.setValidators([Validators.maxLength(RULESET_GIT_TOKEN_MAX)]);
    }

    control.updateValueAndValidity({ emitEvent: false });
  }

  private applyRepoUrlValidators(required: boolean): void {
    const validators = [
      Validators.pattern(/^https:\/\/\S+$/i),
      Validators.maxLength(RULESET_REPO_URL_MAX),
    ];
    this.drawerForm.controls.repoUrl.setValidators(
      required ? [Validators.required, ...validators] : validators,
    );
    this.drawerForm.controls.repoUrl.updateValueAndValidity({
      emitEvent: false,
    });
  }

  private hasGitSourceChanged(
    ruleset: Ruleset,
    values: {
      repoUrl: string;
      ref: string;
      entryPath: string;
    },
  ): boolean {
    const current = ruleset.git;
    return (
      values.repoUrl.trim() !== (current?.repoUrl ?? '') ||
      (values.ref.trim() || 'main') !== (current?.ref ?? 'main') ||
      values.entryPath.trim() !== (current?.entryPath ?? '')
    );
  }

  protected askDeleteFromDrawer(): void {
    const ruleset = this.drawerRuleset();

    if (!ruleset) {
      return;
    }

    this.askDelete(ruleset);
  }

  protected isBuiltinRuleset(ruleset: Ruleset): boolean {
    return ruleset.source === 'builtin' || ruleset.isPlatformDefault;
  }

  protected askDelete(ruleset: Ruleset): void {
    if (this.isBuiltinRuleset(ruleset)) {
      this.toast.show('Built-in platform rulesets cannot be deleted.', {
        variant: 'warning',
      });
      return;
    }

    this.rulesetToDelete.set(ruleset);
    this.deleteModalOpen.set(true);
  }

  protected closeDeleteModal(): void {
    this.deleteModalOpen.set(false);
    this.rulesetToDelete.set(null);
  }

  protected confirmDelete(): void {
    const target = this.rulesetToDelete();

    if (!target || this.deleting()) {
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
          this.toast.show(`Ruleset "${target.name}" deleted.`, { variant: 'success' });
        },
        error: (error: unknown) => {
          this.deleting.set(false);
          this.closeDeleteModal();
          this.toast.show(resolveAdminDeleteError(error, 'Unable to delete ruleset.'), {
            variant: 'danger',
          });
        },
      });
  }
}
