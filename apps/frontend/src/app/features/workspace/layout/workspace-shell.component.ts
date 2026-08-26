import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  HostListener,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import type { Project } from '@apiora/contracts';
import {
  ButtonComponent,
  FieldComponent,
  InputComponent,
  SpinnerComponent,
  ThemeService,
  ToastService,
} from '@apiora/angular-ui';
import { filter, map, startWith } from 'rxjs';

import { AuthService } from '../../../core/auth/services/auth.service';
import { GuidelinesCatalogService } from '../../../core/guidelines/guidelines-catalog.service';
import { VersionFooterComponent } from '../../../core/version/version-footer.component';
import { ProjectsService } from '../../projects/services/projects.service';
import { projectStepRouteSegment } from '../../projects/utils/project-format';

type WorkspaceNavId = 'workspace' | 'projects' | 'oas-tools';

const PROJECT_EDITOR_URL =
  /\/workspace\/projects\/[^/]+\/(info|needs|paths|modeling|security|endpoints)(?:\/|\?|#|$)/;

@Component({
  selector: 'app-workspace-shell',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    RouterLinkActive,
    SpinnerComponent,
    FieldComponent,
    InputComponent,
    ButtonComponent,
    VersionFooterComponent,
  ],
  templateUrl: './workspace-shell.component.html',
  styleUrl: './workspace-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'workspace-shell-host',
    '[class.workspace-shell-host--dark]': 'theme.isDark()',
    '[class.workspace-shell-host--locked]': 'interactionLocked()',
    '[attr.aria-busy]': 'interactionLocked() || switching() ? "true" : null',
  },
})
export class WorkspaceShellComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly projectsService = inject(ProjectsService);
  private readonly guidelinesCatalog = inject(GuidelinesCatalogService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly theme = inject(ThemeService);

  readonly workspaceLabel = input('Workspace');
  /** When true, blocks header/nav clicks (e.g. during OpenAPI import). */
  readonly interactionLocked = input(false);

  protected readonly switchPanelOpen = signal(false);
  protected readonly oasMenuOpen = signal(false);
  protected readonly switching = signal(false);
  protected readonly showSwitchValidation = signal(false);
  protected readonly resumeProject = signal<Project | null>(null);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly activeNav = computed((): WorkspaceNavId => {
    const url = this.currentUrl();
    if (url.startsWith('/workspace/projects')) {
      return 'projects';
    }
    if (url.startsWith('/workspace/oas')) {
      return 'oas-tools';
    }
    return 'workspace';
  });

  protected readonly showResumeBanner = computed(() => {
    return !!this.resumeProject() && !PROJECT_EDITOR_URL.test(this.currentUrl());
  });

  protected readonly resumeProjectLink = computed(() => {
    const project = this.resumeProject();
    if (!project) {
      return null;
    }
    return [
      '/workspace/projects',
      project.id,
      projectStepRouteSegment(project.currentStep),
    ] as const;
  });

  protected readonly switchForm = new FormGroup({
    workspace: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  ngOnInit(): void {
    // Prefetch independently of project/spec/lint so guidelines are ready when the aside opens.
    this.guidelinesCatalog.ensureLoaded();
    this.loadResumeProject();
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.closeSwitchPanel();
    this.closeOasMenu();
  }

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    if (!target.closest('.workspace-shell__oas-menu')) {
      this.closeOasMenu();
    }

    if (!target.closest('.workspace-shell__switch')) {
      this.closeSwitchPanel();
    }
  }

  protected toggleTheme(): void {
    this.theme.toggle();
  }

  protected logout(): void {
    this.auth.logout();
  }

  protected toggleSwitchPanel(): void {
    this.oasMenuOpen.set(false);
    this.switchPanelOpen.update((open) => !open);
  }

  protected toggleOasMenu(): void {
    this.switchPanelOpen.set(false);
    this.oasMenuOpen.update((open) => !open);
  }

  protected closeOasMenu(): void {
    if (!this.oasMenuOpen()) {
      return;
    }
    this.oasMenuOpen.set(false);
  }

  protected showComingSoon(label: string): void {
    this.toast.show(`"${label}" is coming soon.`, { variant: 'info' });
  }

  protected closeSwitchPanel(): void {
    if (this.switching()) {
      return;
    }
    this.switchPanelOpen.set(false);
    this.showSwitchValidation.set(false);
  }

  protected workspaceError(): string {
    if (!this.showSwitchValidation()) {
      return '';
    }
    return this.switchFieldError('workspace', 'Workspace is required.');
  }

  protected emailError(): string {
    if (!this.showSwitchValidation()) {
      return '';
    }
    const control = this.switchForm.controls.email;
    if (control.hasError('required')) {
      return 'Email is required.';
    }
    if (control.hasError('email')) {
      return 'Enter a valid email.';
    }
    return '';
  }

  protected passwordError(): string {
    if (!this.showSwitchValidation()) {
      return '';
    }
    return this.switchFieldError('password', 'Password is required.');
  }

  protected submitSwitchWorkspace(): void {
    if (this.switching()) {
      return;
    }

    this.showSwitchValidation.set(true);
    this.switchForm.markAllAsTouched();
    if (this.switchForm.invalid) {
      return;
    }

    const { email, password } = this.switchForm.getRawValue();
    this.switching.set(true);

    this.auth
      .login({ email, password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.switching.set(false);
          this.switchPanelOpen.set(false);
          this.showSwitchValidation.set(false);
          this.switchForm.reset();
          this.toast.show('Workspace switched.', { variant: 'success' });
          void this.openSwitchedWorkspace();
        },
        error: (error: unknown) => {
          this.switching.set(false);
          this.toast.show(this.resolveSwitchError(error), {
            variant: 'danger',
          });
        },
      });
  }

  private switchFieldError(
    controlName: 'workspace' | 'password',
    requiredMessage: string,
  ): string {
    const control = this.switchForm.controls[controlName];
    if (!control.touched || !control.hasError('required')) {
      return '';
    }
    return requiredMessage;
  }

  private loadResumeProject(): void {
    this.projectsService
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const items = [...response.items].sort(
            (left, right) =>
              new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime(),
          );
          this.resumeProject.set(items[0] ?? null);
        },
        error: () => {
          this.resumeProject.set(null);
        },
      });
  }

  private async openSwitchedWorkspace(): Promise<void> {
    const path = this.router.url.split('?')[0] ?? '';
    if (path === '/workspace') {
      await this.router.navigateByUrl('/', { skipLocationChange: true });
    }
    await this.router.navigateByUrl('/workspace');
  }

  private resolveSwitchError(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Could not switch workspace. Check your credentials.';
    }
    const body = error.error as { message?: string } | null;
    if (typeof body?.message === 'string' && body.message.length > 0) {
      return body.message;
    }
    return 'Could not switch workspace. Check your credentials.';
  }
}
