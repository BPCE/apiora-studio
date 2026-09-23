import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import {
  ButtonComponent,
  FieldComponent,
  InputComponent,
  ThemeService,
  ToastService,
} from '@apiora/angular-ui';

import { AuthService } from '../../../core/auth/services/auth.service';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';
import { VersionFooterComponent } from '../../../core/version/version-footer.component';

@Component({
  selector: 'app-landing-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    FieldComponent,
    InputComponent,
    ButtonComponent,
    VersionFooterComponent,
  ],
  templateUrl: './landing.page.html',
  styleUrl: './landing.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'landing-font',
    id: 'top',
    '[class.landing-dark]': 'theme.isDark()',
  },
})
export class LandingPage implements AfterViewInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly theme = inject(ThemeService);
  protected readonly docsHref = inject(RuntimeConfigService).docsHref;
  protected readonly docsTarget = '_blank';
  protected readonly docsRel = 'noopener noreferrer';

  private readonly demoVideo = viewChild<ElementRef<HTMLVideoElement>>('demoVideo');

  protected readonly currentYear = new Date().getFullYear();

  protected readonly submitting = signal(false);
  protected readonly showValidation = signal(false);

  protected readonly form = new FormGroup({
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

  ngAfterViewInit(): void {
    this.bindDemoVideoPlayback();
  }

  protected toggleTheme(): void {
    this.theme.toggle();
  }

  /** Browsers often block autoplay until the video is visible in the viewport. */
  private bindDemoVideoPlayback(): void {
    const video = this.demoVideo()?.nativeElement;
    if (!video) {
      return;
    }

    video.muted = true;
    video.defaultMuted = true;
    video.volume = 0;

    const play = (): void => {
      video.muted = true;
      video.volume = 0;
      void video.play().catch(() => undefined);
    };

    const onCanPlay = (): void => play();
    video.addEventListener('canplay', onCanPlay);
    this.destroyRef.onDestroy(() => video.removeEventListener('canplay', onCanPlay));

    if (typeof IntersectionObserver === 'undefined') {
      play();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          play();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(video);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  protected scrollToWorkflow(event: Event): void {
    event.preventDefault();
    document.getElementById('workflow')?.scrollIntoView({ behavior: 'smooth' });
  }

  protected scrollToTop(event: Event): void {
    event.preventDefault();
    document.getElementById('top')?.scrollIntoView({ behavior: 'smooth' });
  }

  protected submit(): void {
    this.showValidation.set(true);
    this.form.markAllAsTouched();

    if (this.submitting()) {
      return;
    }

    if (this.form.invalid) {
      return;
    }

    this.submitting.set(true);
    const { email, password } = this.form.getRawValue();

    this.auth
      .login({ email, password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: () => {
        this.submitting.set(false);
        void this.router.navigate(['/workspace']);
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.toast.show(this.resolveLoginError(error), {
          variant: 'danger',
        });
      },
    });
  }

  protected workspaceError(): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls.workspace;
    if (control.hasError('required')) {
      return 'Workspace is required.';
    }
    return '';
  }

  protected emailError(): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls.email;
    if (control.hasError('required')) {
      return 'Email is required.';
    }
    if (control.hasError('email')) {
      return 'Enter a valid email.';
    }
    return '';
  }

  protected passwordError(): string {
    if (!this.showValidation()) {
      return '';
    }
    const control = this.form.controls.password;
    if (control.hasError('required')) {
      return 'Password is required.';
    }
    return '';
  }

  private resolveLoginError(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Invalid workspace email or password.';
    }
    const body = error.error as { message?: string } | null;
    if (typeof body?.message === 'string' && body.message.length > 0) {
      return body.message;
    }
    return 'Invalid workspace email or password.';
  }
}
