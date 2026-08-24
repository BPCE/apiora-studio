import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { API_BASE_URL } from '../../../../core/config/api-url';
import { AdminLoginPage } from './admin-login.page';

type AdminLoginTestApi = {
  submit(): void;
  form: FormGroup;
  emailError(): string;
  passwordError(): string;
  loginFailed(): boolean;
};

function adminJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256' }));
  const payload = btoa(JSON.stringify({ role: 'admin', sub: 'admin@apiora.studio' }));
  return `${header}.${payload}.sig`;
}

describe('AdminLoginPage', () => {
  let fixture: ComponentFixture<AdminLoginPage>;
  let component: AdminLoginTestApi;
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminLoginPage],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'admin', redirectTo: '' }]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(AdminLoginPage);
    component = fixture.componentInstance as unknown as AdminLoginTestApi;
    fixture.detectChanges();
    httpMock.match('/version.json').forEach((req) => req.flush({ version: 'test' }));
    httpMock
      .match(`${API_BASE_URL}/health/version`)
      .forEach((req) => req.flush({ version: 'test' }));
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('shows validation errors when the form is empty', () => {
    component.submit();
    fixture.detectChanges();

    expect(component.emailError()).toBe('Email is required.');
    expect(component.passwordError()).toBe('Password is required.');
    httpMock.expectNone(`${API_BASE_URL}/admin/auth/login`);
  });

  it('navigates to admin shell on successful login', () => {
    component.form.patchValue({
      email: 'admin@apiora.studio',
      password: 'secret',
    });
    component.submit();

    const req = httpMock.expectOne(`${API_BASE_URL}/admin/auth/login`);
    req.flush({ token: adminJwt() });

    expect(router.navigate).toHaveBeenCalledWith(['/admin']);
    expect(component.loginFailed()).toBe(false);
  });

  it('shows API error on invalid credentials', () => {
    component.form.patchValue({
      email: 'admin@apiora.studio',
      password: 'wrong',
    });
    component.submit();

    httpMock
      .expectOne(`${API_BASE_URL}/admin/auth/login`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(component.loginFailed()).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('uses a submit button so Enter submits the form', () => {
    const submit = fixture.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(submit).not.toBeNull();
    expect(submit.textContent).toContain('Login as admin');
  });

  it('submits when Enter is pressed in the password field', () => {
    component.form.patchValue({
      email: 'admin@apiora.studio',
      password: 'secret',
    });
    fixture.detectChanges();

    const password = fixture.nativeElement.querySelector(
      '.admin-login__form input[type="password"]',
    ) as HTMLInputElement;
    password.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );

    const req = httpMock.expectOne(`${API_BASE_URL}/admin/auth/login`);
    req.flush({ token: adminJwt() });

    expect(router.navigate).toHaveBeenCalledWith(['/admin']);
  });
});
