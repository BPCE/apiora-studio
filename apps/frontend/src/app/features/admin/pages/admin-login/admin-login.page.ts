import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  ButtonComponent,
  FieldComponent,
  InputComponent,
  ThemeService,
} from '@apiora/angular-ui';

import { AdminAuthService } from '../../../../core/admin-auth/services/admin-auth.service';
import { VersionFooterComponent } from '../../../../core/version/version-footer.component';

@Component({
  selector: 'app-admin-login-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    FieldComponent,
    InputComponent,
    ButtonComponent,
    VersionFooterComponent,
  ],
  templateUrl: './admin-login.page.html',
  styleUrl: './admin-login.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'admin-login-host',
    '[class.admin-login-host--dark]': 'theme.isDark()',
  },
})
export class AdminLoginPage {
  private readonly adminAuth = inject(AdminAuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly theme = inject(ThemeService);

  protected readonly submitting = signal(false);
  protected readonly showValidation = signal(false);
  protected readonly loginFailed = signal(false);

  protected readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  protected toggleTheme(): void {
    this.theme.toggle();
  }

  protected submit(): void {
    this.showValidation.set(true);
    this.loginFailed.set(false);
    this.form.markAllAsTouched();

    if (this.submitting() || this.form.invalid) {
      return;
    }

    this.submitting.set(true);
    const { email, password } = this.form.getRawValue();

    this.adminAuth
      .login({ email, password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submitting.set(false);
          void this.router.navigate(['/admin']);
        },
        error: () => {
          this.submitting.set(false);
          this.loginFailed.set(true);
        },
      });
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
}
