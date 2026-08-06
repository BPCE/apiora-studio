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
import { switchMap } from 'rxjs';

import { AuthService } from '../../../core/auth/services/auth.service';
import { readWorkspaceLabel } from '../../../core/auth/utils/jwt-workspace';
import {
  OpenApiImportModalComponent,
  type OpenApiImportResult,
} from '../../projects/components/openapi-import-modal/openapi-import-modal.component';
import { ProjectsService } from '../../projects/services/projects.service';
import { resolveProjectCreateError } from '../../projects/utils/resolve-project-create-error.util';
import {
  WORKSPACE_HUB_CARDS,
  WORKSPACE_JOURNEY_STEPS,
  WORKSPACE_OAS_TOOLS,
  WORKSPACE_QUICK_ACTIONS,
  WORKSPACE_SETTINGS,
} from '../config/workspace-dashboard.data';
import { WorkspaceShellComponent } from '../layout/workspace-shell.component';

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
  protected readonly newRestApiModalOpen = signal(false);
  protected readonly importModalOpen = signal(false);
  protected readonly showRestApiValidation = signal(false);
  protected readonly createError = signal('');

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
    this.importing.set(true);

    this.projectsService
      .create({ title })
      .pipe(
        switchMap((project) =>
          this.projectsService
            .saveSpec(project.id, result.yaml)
            .pipe(switchMap(() => this.projectsService.get(project.id))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (project) => {
          this.importing.set(false);
          this.importModalOpen.set(false);
          this.toast.show(`Imported "${project.title}" into the editor.`, {
            variant: 'success',
          });
          void this.router.navigate(['/workspace/projects', project.id, 'info'], {
            queryParams: { tab: 'code' },
          });
        },
        error: (error: unknown) => {
          this.importing.set(false);
          this.toast.show(resolveProjectCreateError(error), { variant: 'danger' });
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
    if (tool.action === 'import-openapi') {
      this.openImportModal();
      return;
    }
    this.showComingSoon(tool.comingSoonKey);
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
