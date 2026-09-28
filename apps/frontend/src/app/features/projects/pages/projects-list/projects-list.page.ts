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
import { Router } from '@angular/router';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  SpinnerComponent,
  ToastService,
} from '@apiora/angular-ui';
import { resolveImportedOpenApiProjectTitle } from '@apiora/studio-spec';

import type { Project, ProjectType } from '@apiora/contracts';
import { DEFAULT_PROJECT_SPEC_VERSION } from '@apiora/contracts';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../../core/auth/utils/jwt-workspace';
import { WorkspaceShellComponent } from '../../../workspace/layout/workspace-shell.component';
import { resolveProjectImportError } from '../../../workspace/utils/resolve-project-import-error.util';

import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../../components/openapi-import-modal/openapi-import-modal.component';
import { BusyProgressOverlayComponent } from '../../components/busy-progress-overlay/busy-progress-overlay.component';
import {
  OPENAPI_IMPORT_LARGE_PROGRESS_MESSAGES,
  OPENAPI_IMPORT_PROGRESS_MESSAGES,
} from '../../config/busy-progress.messages';
import { ProjectClientStateService } from '../../services/project-client-state.service';
import { ProjectsService } from '../../services/projects.service';
import { isLargeOpenApiImport } from '../../utils/openapi-import-size.util';
import {
  formatProjectStep,
  formatProjectSpecLabel,
  formatProjectTypeLabel,
  formatProjectUpdatedDate,
  formatProjectCardTitle,
  formatProjectCardVersion,
  matchesProjectVersionFilter,
  projectCardHoverClass,
  projectSearchHaystack,
  projectStepRouteSegment,
  projectTypeBadgeClass,
} from '../../utils/project-format';
import type { ProjectSort } from './projects-list.types';
import { resolveProjectCreateError } from '../../utils/resolve-project-create-error.util';

@Component({
  selector: 'app-projects-list-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    WorkspaceShellComponent,
    ButtonComponent,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    SpinnerComponent,
    OpenApiImportModalComponent,
    BusyProgressOverlayComponent,
  ],
  templateUrl: './projects-list.page.html',
  styleUrl: './projects-list.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsListPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly projectsService = inject(ProjectsService);
  private readonly clientState = inject(ProjectClientStateService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly creating = signal(false);
  protected readonly importing = signal(false);
  protected readonly importFileName = signal('');
  protected readonly importIsLarge = signal(false);
  protected readonly newProjectModalOpen = signal(false);
  protected readonly importModalOpen = signal(false);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly deleteProjectModalOpen = signal(false);
  protected readonly projectToDelete = signal<Project | null>(null);
  protected readonly showProjectValidation = signal(false);
  protected readonly createError = signal('');
  protected readonly selectedSpecVersion = signal<'3.0.3' | '3.1.0'>(DEFAULT_PROJECT_SPEC_VERSION);

  protected readonly projects = signal<Project[]>([]);
  protected readonly searchQuery = signal('');
  protected readonly typeFilter = signal<ProjectType | ''>('');
  protected readonly versionFilter = signal('');
  protected readonly sortBy = signal<ProjectSort>('recent');

  protected readonly importProgressTitle = computed(() =>
    this.importIsLarge() ? 'Importing a large OpenAPI contract' : 'Importing OpenAPI contract',
  );

  protected readonly importProgressMessages = computed(() =>
    this.importIsLarge()
      ? OPENAPI_IMPORT_LARGE_PROGRESS_MESSAGES
      : OPENAPI_IMPORT_PROGRESS_MESSAGES,
  );

  protected readonly workspaceLabel = computed(() => {
    const token = this.auth.token();
    if (!token) {
      return 'Workspace';
    }
    return readWorkspaceLabel(token);
  });

  protected readonly stats = computed(() => {
    const items = this.projects();
    return {
      total: items.length,
      rest: items.filter((project) => project.projectType === 'rest').length,
      asyncapi: items.filter((project) => project.projectType === 'asyncapi').length,
      arazzo: items.filter((project) => project.projectType === 'arazzo').length,
    };
  });

  protected readonly filteredProjects = computed(() => {
    const search = this.searchQuery().trim().toLowerCase();
    const type = this.typeFilter();
    const version = this.versionFilter();
    const sort = this.sortBy();

    let items = this.projects().filter((project) => {
      const matchesSearch = !search || projectSearchHaystack(project).includes(search);
      const matchesType = !type || project.projectType === type;
      const matchesVersion = matchesProjectVersionFilter(project.documentVersion, version);

      return matchesSearch && matchesType && matchesVersion;
    });

    items = [...items];

    if (sort === 'name') {
      items.sort((left, right) => left.title.localeCompare(right.title));
    } else {
      items.sort(
        (left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime(),
      );
    }

    return items;
  });

  protected readonly projectForm = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  ngOnInit(): void {
    this.loadProjects();
    this.projectForm.controls.title.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.createError.set(''));
  }

  protected formatProjectStep = formatProjectStep;
  protected formatProjectSpecLabel = formatProjectSpecLabel;
  protected formatProjectTypeLabel = formatProjectTypeLabel;
  protected formatProjectUpdatedDate = formatProjectUpdatedDate;
  protected formatProjectCardTitle = formatProjectCardTitle;
  protected formatProjectCardVersion = formatProjectCardVersion;
  protected projectCardHoverClass = projectCardHoverClass;
  protected projectTypeBadgeClass = projectTypeBadgeClass;

  protected onSearchInput(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
  }

  protected onTypeFilterChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.typeFilter.set(value as ProjectType | '');
  }

  protected onVersionFilterChange(event: Event): void {
    this.versionFilter.set((event.target as HTMLSelectElement).value);
  }

  protected onSortChange(event: Event): void {
    this.sortBy.set((event.target as HTMLSelectElement).value as ProjectSort);
  }

  protected openNewProjectModal(): void {
    this.showProjectValidation.set(false);
    this.createError.set('');
    this.selectedSpecVersion.set(DEFAULT_PROJECT_SPEC_VERSION);
    this.projectForm.reset();
    this.newProjectModalOpen.set(true);
  }

  protected closeNewProjectModal(): void {
    if (this.creating()) {
      return;
    }
    this.newProjectModalOpen.set(false);
    this.showProjectValidation.set(false);
    this.createError.set('');
    this.selectedSpecVersion.set(DEFAULT_PROJECT_SPEC_VERSION);
    this.projectForm.reset();
  }

  protected selectSpecVersion(version: '3.0.3' | '3.1.0'): void {
    this.selectedSpecVersion.set(version);
  }

  protected openImportFromNewProject(): void {
    if (this.creating()) {
      return;
    }
    this.closeNewProjectModal();
    this.importModalOpen.set(true);
  }

  protected closeImportModal(): void {
    if (this.importing()) {
      return;
    }
    this.importModalOpen.set(false);
  }

  isImportInProgress(): boolean {
    return this.importing();
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.importing()) {
      return;
    }
    event.preventDefault();
    event.returnValue = true;
  }

  protected submitOpenApiImport(result: OpenApiImportResult): void {
    if (this.importing()) {
      return;
    }

    const title = resolveImportedOpenApiProjectTitle(result.yaml, result.fileName);
    this.importFileName.set(result.fileName);
    this.importIsLarge.set(isLargeOpenApiImport(result.yaml));
    this.importing.set(true);

    this.projectsService
      .importProject({ content: result.yaml, title })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (project) => {
          this.importing.set(false);
          this.importModalOpen.set(false);
          this.importFileName.set('');
          this.importIsLarge.set(false);
          this.toast.show(`Imported "${project.title}".`, {
            variant: 'success',
          });
          this.clientState.rememberResume(project);
          void this.router.navigate(['/workspace/projects', project.id, 'info']);
        },
        error: (error: unknown) => {
          this.importing.set(false);
          this.importFileName.set('');
          this.importIsLarge.set(false);
          this.toast.show(resolveProjectImportError(error), { variant: 'danger' });
        },
      });
  }

  protected submitNewProject(): void {
    this.showProjectValidation.set(true);
    this.createError.set('');
    this.projectForm.markAllAsTouched();

    if (this.creating() || this.projectForm.invalid) {
      return;
    }

    this.creating.set(true);
    const { title } = this.projectForm.getRawValue();
    const specVersion = this.selectedSpecVersion();

    this.projectsService
      .create({ title, specVersion })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (project) => {
          this.creating.set(false);
          this.newProjectModalOpen.set(false);
          this.showProjectValidation.set(false);
          this.selectedSpecVersion.set(DEFAULT_PROJECT_SPEC_VERSION);
          this.projectForm.reset();
          this.toast.show(`Project "${title}" created.`, { variant: 'success' });
          this.clientState.rememberResume(project);
          void this.router.navigate(['/workspace/projects', project.id, 'info']);
        },
        error: (error: unknown) => {
          this.creating.set(false);
          this.createError.set(resolveProjectCreateError(error));
        },
      });
  }

  protected openDeleteProjectModal(project: Project, event: Event): void {
    event.stopPropagation();

    if (this.deletingId()) {
      return;
    }

    this.projectToDelete.set(project);
    this.deleteProjectModalOpen.set(true);
  }

  protected closeDeleteProjectModal(): void {
    if (this.deletingId()) {
      return;
    }

    this.deleteProjectModalOpen.set(false);
    this.projectToDelete.set(null);
  }

  protected confirmDeleteProject(): void {
    const project = this.projectToDelete();
    if (!project || this.deletingId()) {
      return;
    }

    this.deletingId.set(project.id);

    this.projectsService
      .delete(project.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deletingId.set(null);
          this.deleteProjectModalOpen.set(false);
          this.projectToDelete.set(null);
          this.clientState.clear(project.id);
          this.toast.show(`Project "${formatProjectCardTitle(project.title)}" deleted.`, {
            variant: 'success',
          });
          this.loadProjects();
        },
        error: () => {
          this.deletingId.set(null);
          this.toast.show('Could not delete project.', { variant: 'danger' });
        },
      });
  }

  protected openProject(project: Project): void {
    void this.router.navigate([
      '/workspace/projects',
      project.id,
      projectStepRouteSegment(project.currentStep),
    ]);
  }

  protected projectTitleError(): string {
    if (!this.showProjectValidation()) {
      return '';
    }
    return this.projectForm.controls.title.hasError('required') ? 'Project name is required.' : '';
  }

  private loadProjects(): void {
    this.loading.set(true);

    this.projectsService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.projects.set(response.items);
          this.clientState.syncResumeFromProjects(response.items);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.toast.show('Could not load projects.', { variant: 'danger' });
        },
      });
  }
}
