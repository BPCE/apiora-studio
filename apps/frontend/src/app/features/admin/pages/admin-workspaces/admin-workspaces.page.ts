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
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ButtonComponent,
  FieldComponent,
  InputComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  EmptyStateComponent,
  SpinnerComponent,
  ToastService,
} from '@apiora/angular-ui';

import { AdminConfirmDeleteComponent } from '../../components/admin-confirm-delete/admin-confirm-delete.component';

import { WorkspacesService } from '../../services/workspaces.service';
import {
  resolveAdminDeleteError,
} from '../../shared/admin-delete.util';
import {
  ADMIN_PAGE_SIZES,
  adminShowingRange,
  adminTotalPages,
  adminVisiblePages,
  clampAdminPage,
  compareByName,
  isAdminPageSize,
  matchesAdminSearch,
  sliceAdminPage,
  toggleAdminSort,
  type AdminPageSize,
  type AdminSortDir,
} from '../../shared/admin-list-query.util';
import {
  formatWorkspaceCredentials,
  type WorkspaceCredentials,
} from '../../utils/workspace-credentials';
import {
  WORKSPACE_PASSWORD_MIN_LENGTH,
  type Workspace,
  type WorkspaceStatus,
} from '@apiora/contracts';
import { generateSecurePassword } from '../../utils/generate-secure-password';

type WorkspaceModalStep = 'manage' | 'handoff';
type WorkspaceModalContext = 'create' | 'manage';
type WorkspaceStatusFilter = '' | WorkspaceStatus;
type WorkspaceSortKey = 'name' | 'email' | 'status';

@Component({
  selector: 'app-admin-workspaces-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FieldComponent,
    InputComponent,
    ButtonComponent,
    SpinnerComponent,
    EmptyStateComponent,
    AdminConfirmDeleteComponent,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
  ],
  templateUrl: './admin-workspaces.page.html',
  styleUrl: './admin-workspaces.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminWorkspacesPage implements OnInit {
  private readonly workspacesService = inject(WorkspacesService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);
  protected readonly creating = signal(false);
  protected readonly showValidation = signal(false);
  protected readonly showResetValidation = signal(false);
  protected readonly createError = signal('');
  protected readonly workspaces = signal<Workspace[]>([]);
  protected readonly searchQuery = signal('');
  protected readonly sortKey = signal<WorkspaceSortKey>('name');
  protected readonly sortDir = signal<AdminSortDir>('asc');
  protected readonly statusFilter = signal<WorkspaceStatusFilter>('');
  protected readonly tablePage = signal(1);
  protected readonly pageSize = signal<AdminPageSize>(10);
  protected readonly pageSizes = ADMIN_PAGE_SIZES;
  protected readonly filteredWorkspaces = computed(() => {
    const status = this.statusFilter();
    const query = this.searchQuery();
    const filtered = this.workspaces().filter((workspace) => {
      if (status && workspace.status !== status) {
        return false;
      }
      return matchesAdminSearch(`${workspace.name} ${workspace.email} ${workspace.slug}`, query);
    });
    const key = this.sortKey();
    const dir = this.sortDir();
    return [...filtered].sort((left, right) => {
      if (key === 'email') {
        return compareByName(left.email, right.email, dir);
      }
      if (key === 'status') {
        return compareByName(left.status, right.status, dir);
      }
      return compareByName(left.name, right.name, dir);
    });
  });
  protected readonly totalPages = computed(() =>
    adminTotalPages(this.filteredWorkspaces().length, this.pageSize()),
  );
  protected readonly currentPage = computed(() =>
    clampAdminPage(this.tablePage(), this.filteredWorkspaces().length, this.pageSize()),
  );
  protected readonly pagedWorkspaces = computed(() =>
    sliceAdminPage(this.filteredWorkspaces(), this.currentPage(), this.pageSize()),
  );
  protected readonly showingRange = computed(() =>
    adminShowingRange(
      this.currentPage(),
      this.pageSize(),
      this.filteredWorkspaces().length,
    ),
  );
  protected readonly visiblePages = computed(() =>
    adminVisiblePages(this.currentPage(), this.totalPages()),
  );
  protected readonly page = signal(1);
  protected readonly hasNext = signal(false);
  protected readonly createModalOpen = signal(false);
  protected readonly workspaceModalOpen = signal(false);
  protected readonly workspaceModalStep = signal<WorkspaceModalStep>('handoff');
  protected readonly workspaceModalContext = signal<WorkspaceModalContext>(
    'create',
  );
  protected readonly handoffCredentials = signal<WorkspaceCredentials | null>(
    null,
  );
  protected readonly selectedWorkspace = signal<Workspace | null>(null);
  protected readonly resettingPassword = signal(false);
  protected readonly updatingStatus = signal(false);
  protected readonly deleteModalOpen = signal(false);
  protected readonly deleting = signal(false);
  protected readonly workspaceToDelete = signal<Workspace | null>(null);

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(WORKSPACE_PASSWORD_MIN_LENGTH),
      ],
    }),
  });

  protected readonly resetForm = new FormGroup({
    password: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.minLength(WORKSPACE_PASSWORD_MIN_LENGTH),
      ],
    }),
  });

  ngOnInit(): void {
    this.loadPage(1, false);
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.showValidation.set(false);
        this.createError.set('');
      });
    this.resetForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.showResetValidation.set(false);
      });
  }

  protected onSearchInput(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
    this.tablePage.set(1);
  }

  protected onPageSizeChange(event: Event): void {
    const value = Number((event.target as HTMLSelectElement).value);
    if (isAdminPageSize(value)) {
      this.pageSize.set(value);
      this.tablePage.set(1);
    }
  }

  protected goToPage(page: number): void {
    this.tablePage.set(
      clampAdminPage(page, this.filteredWorkspaces().length, this.pageSize()),
    );
  }

  protected toggleSort(key: WorkspaceSortKey): void {
    const next = toggleAdminSort(this.sortKey(), this.sortDir(), key);
    this.sortKey.set(next.key);
    this.sortDir.set(next.dir);
    this.tablePage.set(1);
  }

  protected sortAria(key: WorkspaceSortKey): 'ascending' | 'descending' | 'none' {
    if (this.sortKey() !== key) {
      return 'none';
    }
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  protected onStatusFilterChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value === '' || value === 'active' || value === 'archived') {
      this.statusFilter.set(value);
      this.tablePage.set(1);
    }
  }

  protected submitCreate(): void {
    this.showValidation.set(true);
    this.createError.set('');
    this.form.markAllAsTouched();

    if (this.creating()) {
      return;
    }
    if (this.form.invalid) {
      if (this.form.controls.password.invalid) {
        this.createError.set(
          `Password is required (min. ${WORKSPACE_PASSWORD_MIN_LENGTH} characters).`,
        );
      }
      return;
    }

    this.creating.set(true);
    const { name, email, password } = this.form.getRawValue();

    this.workspacesService
      .create({ name, email, password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (workspace) => {
          this.workspaces.update((items) => [workspace, ...items]);
          this.form.reset();
          this.showValidation.set(false);
          this.creating.set(false);
          this.createModalOpen.set(false);
          this.openCredentialsHandoff(
            {
              workspace: workspace.name,
              email: workspace.email,
              password,
            },
            'create',
          );
        },
        error: (error: unknown) => {
          this.creating.set(false);
          this.createError.set(this.resolveCreateError(error));
        },
      });
  }

  protected loadMore(): void {
    if (this.loadingMore() || !this.hasNext()) {
      return;
    }
    this.loadPage(this.page() + 1, true);
  }

  protected openDeleteModal(workspace: Workspace): void {
    this.workspaceToDelete.set(workspace);
    this.deleteModalOpen.set(true);
  }

  protected closeDeleteModal(): void {
    if (this.deleting()) {
      return;
    }
    this.deleteModalOpen.set(false);
    this.workspaceToDelete.set(null);
  }

  protected fillGeneratedCreatePassword(): void {
    this.form.controls.password.setValue(generateSecurePassword());
    this.form.controls.password.markAsDirty();
  }

  protected fillGeneratedResetPassword(): void {
    this.resetForm.controls.password.setValue(generateSecurePassword());
    this.resetForm.controls.password.markAsDirty();
  }

  protected openCreateModal(): void {
    this.showValidation.set(false);
    this.createError.set('');
    this.createModalOpen.set(true);
  }

  protected closeCreateModal(): void {
    if (this.creating()) {
      return;
    }
    this.createModalOpen.set(false);
  }

  protected openEditWorkspaceModal(workspace: Workspace): void {
    this.selectedWorkspace.set(workspace);
    this.handoffCredentials.set(null);
    this.showResetValidation.set(false);
    this.resetForm.reset();
    this.workspaceModalContext.set('manage');
    this.workspaceModalStep.set('manage');
    this.workspaceModalOpen.set(true);
  }

  protected confirmResetPassword(): void {
    const workspace = this.selectedWorkspace();
    if (!workspace || this.resettingPassword()) {
      return;
    }

    this.showResetValidation.set(true);
    this.resetForm.markAllAsTouched();
    if (this.resetForm.invalid) {
      return;
    }

    const password = this.resetForm.getRawValue().password;
    this.resettingPassword.set(true);

    this.workspacesService
      .resetPassword(workspace.id, password)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.resettingPassword.set(false);
          this.openCredentialsHandoff(
            {
              workspace: workspace.name,
              email: workspace.email,
              password,
            },
            'manage',
          );
        },
        error: () => {
          this.resettingPassword.set(false);
          this.toast.show('Could not reset workspace password.', {
            variant: 'danger',
          });
        },
      });
  }

  protected toggleWorkspaceStatus(): void {
    const workspace = this.selectedWorkspace();
    if (!workspace || this.updatingStatus()) {
      return;
    }

    const nextStatus: WorkspaceStatus =
      workspace.status === 'active' ? 'archived' : 'active';
    this.updatingStatus.set(true);

    this.workspacesService
      .updateStatus(workspace.id, nextStatus)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.patchWorkspace(updated);
          this.selectedWorkspace.set(updated);
          this.updatingStatus.set(false);
          this.toast.show(
            updated.status === 'active'
              ? `Workspace "${updated.name}" is active again.`
              : `Workspace "${updated.name}" is blocked.`,
            { variant: 'success' },
          );
        },
        error: () => {
          this.updatingStatus.set(false);
          this.toast.show('Could not update workspace status.', {
            variant: 'danger',
          });
        },
      });
  }

  protected workspaceStatusLabel(status: WorkspaceStatus): string {
    return status === 'active' ? 'Active' : 'Blocked';
  }

  protected isWorkspaceActive(status: WorkspaceStatus): boolean {
    return status === 'active';
  }

  protected workspaceModalTitle(): string {
    if (this.workspaceModalStep() === 'manage') {
      return 'Manage workspace';
    }
    return this.workspaceModalContext() === 'manage'
      ? 'New workspace credentials'
      : 'Workspace credentials';
  }

  protected workspaceModalLead(): string {
    if (this.workspaceModalStep() === 'manage') {
      return 'Block the account, or set a new password for the workspace owner.';
    }
    return 'Share these details securely with the workspace owner. The password is not stored in this console and cannot be shown again.';
  }

  protected closeWorkspaceModal(): void {
    this.workspaceModalOpen.set(false);
    this.handoffCredentials.set(null);
    this.selectedWorkspace.set(null);
    this.showResetValidation.set(false);
    this.resetForm.reset();
    this.workspaceModalStep.set('handoff');
    this.workspaceModalContext.set('create');
    this.resettingPassword.set(false);
    this.updatingStatus.set(false);
  }

  protected async copyCredentials(): Promise<void> {
    const credentials = this.handoffCredentials();
    if (!credentials) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        formatWorkspaceCredentials(credentials),
      );
      this.toast.show('Workspace credentials copied to clipboard.', {
        variant: 'success',
      });
    } catch {
      this.toast.show('Could not copy credentials to clipboard.', {
        variant: 'danger',
      });
    }
  }

  protected confirmDelete(): void {
    const workspace = this.workspaceToDelete();
    if (!workspace || this.deleting()) {
      return;
    }

    this.deleting.set(true);
    this.workspacesService
      .delete(workspace.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.workspaces.update((items) =>
            items.filter((item) => item.id !== workspace.id),
          );
          this.deleting.set(false);
          this.deleteModalOpen.set(false);
          this.workspaceToDelete.set(null);
          this.toast.show(`Workspace "${workspace.name}" deleted.`, {
            variant: 'success',
          });
        },
        error: (error: unknown) => {
          this.deleting.set(false);
          this.toast.show(resolveAdminDeleteError(error, 'Could not delete workspace.'), {
            variant: 'danger',
          });
        },
      });
  }

  protected nameError(): string {
    return this.fieldError('name', 'Workspace name is required.');
  }

  protected passwordError(): string {
    return this.passwordControlError(this.form.controls.password, this.showValidation());
  }

  protected resetPasswordError(): string {
    return this.passwordControlError(
      this.resetForm.controls.password,
      this.showResetValidation(),
    );
  }

  protected emailError(): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls.email;
    if (control.hasError('required')) {
      return 'Owner email is required.';
    }
    if (control.hasError('email')) {
      return 'Enter a valid email.';
    }
    return '';
  }

  private fieldError(controlName: 'name', message: string): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls[controlName];
    return control.hasError('required') ? message : '';
  }

  private passwordControlError(
    control: FormControl<string>,
    show: boolean,
  ): string {
    if (!show) {
      return '';
    }
    if (control.hasError('required')) {
      return 'Password is required.';
    }
    if (control.hasError('minlength')) {
      return `Password must be at least ${WORKSPACE_PASSWORD_MIN_LENGTH} characters long.`;
    }
    return '';
  }

  private loadPage(nextPage: number, append: boolean): void {
    if (append) {
      this.loadingMore.set(true);
    } else {
      this.loading.set(true);
    }

    this.workspacesService
      .list(nextPage)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.page.set(response.page);
          this.hasNext.set(response.hasNext);
          this.workspaces.update((items) =>
            append ? [...items, ...response.items] : response.items,
          );
          this.loading.set(false);
          this.loadingMore.set(false);
        },
        error: () => {
          if (!append) {
            this.workspaces.set([]);
          }
          this.loading.set(false);
          this.loadingMore.set(false);
          this.toast.show('Could not load workspaces.', { variant: 'danger' });
        },
      });
  }

  private openCredentialsHandoff(
    credentials: WorkspaceCredentials,
    context: WorkspaceModalContext,
  ): void {
    this.handoffCredentials.set(credentials);
    this.workspaceModalContext.set(context);
    this.workspaceModalStep.set('handoff');
    this.workspaceModalOpen.set(true);
  }

  private patchWorkspace(updated: Workspace): void {
    this.workspaces.update((items) =>
      items.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  private resolveCreateError(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Could not create workspace. Try again.';
    }
    const body = error.error as { message?: string } | null;
    if (typeof body?.message === 'string' && body.message.length > 0) {
      return body.message;
    }
    return 'Could not create workspace. Try again.';
  }
}
