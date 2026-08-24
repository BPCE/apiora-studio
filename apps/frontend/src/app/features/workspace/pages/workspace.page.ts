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
import { ActivatedRoute, Router } from '@angular/router';
import {
  ButtonComponent,
  ModalBodyComponent,
  ModalComponent,
  ModalFooterComponent,
  ModalHeaderComponent,
  ToastService,
} from '@apiora/angular-ui';
import { resolveImportedOpenApiProjectTitle } from '@apiora/studio-spec';
import { catchError, map, of, switchMap, throwError } from 'rxjs';

import { AuthService } from '../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../core/auth/utils/jwt-workspace';
import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../../projects/components/openapi-import-modal/openapi-import-modal.component';
import { BusyProgressOverlayComponent } from '../../projects/components/busy-progress-overlay/busy-progress-overlay.component';
import {
  OPENAPI_IMPORT_LARGE_PROGRESS_MESSAGES,
  OPENAPI_IMPORT_PROGRESS_MESSAGES,
} from '../../projects/config/busy-progress.messages';
import { ProjectsService } from '../../projects/services/projects.service';
import { resolveProjectCreateError } from '../../projects/utils/resolve-project-create-error.util';
import {
  WORKSPACE_HUB_CARDS,
  WORKSPACE_JOURNEY_STEPS,
  WORKSPACE_OAS_TOOLS,
  WORKSPACE_QUICK_ACTIONS,
  WORKSPACE_SETTINGS,
  type WorkspaceSettingCard,
} from '../config/workspace-dashboard.data';
import { WorkspaceShellComponent } from '../layout/workspace-shell.component';
import { isLargeOpenApiImport } from '../../projects/utils/openapi-import-size.util';
import { resolveProjectImportError } from '../utils/resolve-project-import-error.util';

@Component({
  selector: 'app-workspace-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    WorkspaceShellComponent,
    ButtonComponent,
    ModalComponent,
    ModalHeaderComponent,
    ModalBodyComponent,
    ModalFooterComponent,
    OpenApiImportModalComponent,
    BusyProgressOverlayComponent,
  ],
  templateUrl: './workspace.page.html',
  styleUrl: './workspace.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspacePage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly projectsService = inject(ProjectsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly journeySteps = WORKSPACE_JOURNEY_STEPS;
  protected readonly hubCards = WORKSPACE_HUB_CARDS;
  protected readonly quickActions = WORKSPACE_QUICK_ACTIONS;
  protected readonly oasTools = WORKSPACE_OAS_TOOLS;
  protected readonly settingsCards = WORKSPACE_SETTINGS;

  protected readonly creating = signal(false);
  protected readonly importing = signal(false);
  protected readonly importFileName = signal('');
  protected readonly importIsLarge = signal(false);
  protected readonly newRestApiModalOpen = signal(false);
  protected readonly importModalOpen = signal(false);
  protected readonly showRestApiValidation = signal(false);
  protected readonly createError = signal('');

  protected readonly importProgressTitle = computed(() =>
    this.importIsLarge()
      ? 'Importing a large OpenAPI contract'
      : 'Importing OpenAPI contract',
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

  protected readonly restApiForm = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  /** Used by `workspaceImportInProgressGuard` to block route changes mid-import. */
  isImportInProgress(): boolean {
    return this.importing();
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.importing()) {
      return;
    }
    event.preventDefault();
    // Chromium still requires returnValue to be set for the native confirm dialog.
    event.returnValue = true;
  }

  ngOnInit(): void {
    this.projectsService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => undefined,
      });

    this.restApiForm.controls.title.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.createError.set(''));

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (params.get('import') === 'openapi') {
        this.openImportModal();
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { import: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    });
  }

  protected openNewRestApiModal(): void {
    this.showRestApiValidation.set(false);
    this.createError.set('');
    this.restApiForm.reset();
    this.newRestApiModalOpen.set(true);
  }

  protected closeNewRestApiModal(): void {
    if (this.creating()) {
      return;
    }
    this.newRestApiModalOpen.set(false);
    this.showRestApiValidation.set(false);
    this.createError.set('');
    this.restApiForm.reset();
  }

  protected openImportModal(): void {
    this.importModalOpen.set(true);
  }

  protected closeImportModal(): void {
    if (this.importing()) {
      return;
    }
    this.importModalOpen.set(false);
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
      .create({ title })
      .pipe(
        switchMap((project) =>
          this.projectsService.saveSpec(project.id, result.yaml).pipe(
            // Only roll back when saveSpec fails — not when a later step fails.
            catchError((saveError: unknown) =>
              this.projectsService.delete(project.id).pipe(
                catchError(() => of(null)),
                switchMap(() => throwError(() => saveError)),
              ),
            ),
            map(() => project),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (project) => {
          this.importing.set(false);
          this.importModalOpen.set(false);
          this.importFileName.set('');
          this.importIsLarge.set(false);
          this.toast.show(`Imported "${project.title}" into the editor.`, {
            variant: 'success',
          });
          void this.router.navigate(['/workspace/projects', project.id, 'info'], {
            queryParams: { tab: 'code' },
          });
        },
        error: (error: unknown) => {
          this.importing.set(false);
          this.importFileName.set('');
          this.importIsLarge.set(false);
          this.toast.show(resolveProjectImportError(error), { variant: 'danger' });
        },
      });
  }

  protected submitNewRestApi(): void {
    this.showRestApiValidation.set(true);
    this.createError.set('');
    this.restApiForm.markAllAsTouched();

    if (this.creating() || this.restApiForm.invalid) {
      return;
    }

    this.creating.set(true);
    const { title } = this.restApiForm.getRawValue();

    this.projectsService
      .create({ title })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (project) => {
          this.creating.set(false);
          this.newRestApiModalOpen.set(false);
          this.showRestApiValidation.set(false);
          this.restApiForm.reset();
          this.toast.show(`Project "${title}" created.`, { variant: 'success' });
          void this.router.navigate(['/workspace/projects', project.id, 'info']);
        },
        error: (error: unknown) => {
          this.creating.set(false);
          this.createError.set(resolveProjectCreateError(error));
        },
      });
  }

  protected onHubCard(card: (typeof WORKSPACE_HUB_CARDS)[number]): void {
    if (card.action === 'projects') {
      void this.router.navigate(['/workspace/projects']);
      return;
    }
    this.showComingSoon(card.comingSoonKey ?? 'feature');
  }

  protected onQuickAction(action: (typeof WORKSPACE_QUICK_ACTIONS)[number]): void {
    if (action.action === 'new-rest-api') {
      this.openNewRestApiModal();
      return;
    }
    if (action.action === 'import-openapi') {
      this.openImportModal();
      return;
    }
    this.showComingSoon(action.comingSoonKey ?? 'feature');
  }

  protected onOasTool(tool: (typeof WORKSPACE_OAS_TOOLS)[number]): void {
    void this.router.navigateByUrl(tool.route);
  }

  protected onSetting(setting: WorkspaceSettingCard): void {
    if (setting.route) {
      void this.router.navigateByUrl(setting.route);
      return;
    }
    this.showComingSoon(setting.comingSoonKey ?? 'feature');
  }

  protected showComingSoon(key: string): void {
    this.toast.show(`"${key}" is coming soon.`, { variant: 'info' });
  }

  protected restApiTitleError(): string {
    if (!this.showRestApiValidation()) {
      return '';
    }
    return this.restApiForm.controls.title.hasError('required') ? 'Project name is required.' : '';
  }
}
