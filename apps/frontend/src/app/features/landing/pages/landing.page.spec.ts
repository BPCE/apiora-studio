import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { Router, provideRouter } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';
import { vi } from 'vitest';

import { API_BASE_URL } from '../../../core/config/api-url';
import { LandingPage } from './landing.page';

/** Test-only access to protected members without weakening component APIs. */
type LandingTestApi = {
  submit(): void;
  form: FormGroup;
  workspaceError(): string;
  emailError(): string;
  passwordError(): string;
};

describe('LandingPage', () => {
  let fixture: ComponentFixture<LandingPage>;
  let component: LandingTestApi;
  let httpMock: HttpTestingController;
  let router: Router;
  let toastShow: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    toastShow = vi.fn();

    await TestBed.configureTestingModule({
      imports: [LandingPage],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'workspace', redirectTo: '' }]),
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(LandingPage);
    component = fixture.componentInstance as unknown as LandingTestApi;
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

  it('does not expose validation messages before submit', () => {
    expect(component.workspaceError()).toBe('');
    expect(component.emailError()).toBe('');
    expect(component.passwordError()).toBe('');
  });

  it('shows validation errors and skips the API when the form is empty', () => {
    component.submit();
    fixture.detectChanges();

    expect(component.workspaceError()).toBe('Workspace is required.');
    expect(component.emailError()).toBe('Email is required.');
    expect(component.passwordError()).toBe('Password is required.');
    expect(toastShow).not.toHaveBeenCalled();
    httpMock.expectNone(`${API_BASE_URL}/auth/login`);
  });

  it('rejects invalid email without calling login', () => {
    component.form.patchValue({
      workspace: 'acme',
      email: 'not-an-email',
      password: 'secret',
    });
    component.submit();
    fixture.detectChanges();

    expect(component.emailError()).toBe('Enter a valid email.');
    httpMock.expectNone(`${API_BASE_URL}/auth/login`);
  });

  it('sends only email and password on successful login', () => {
    component.form.patchValue({
      workspace: 'acme',
      email: 'user@test.com',
      password: 'secret',
    });
    component.submit();

    const req = httpMock.expectOne(`${API_BASE_URL}/auth/login`);
    expect(req.request.body).toEqual({
      email: 'user@test.com',
      password: 'secret',
    });
    req.flush({ token: 'jwt-abc' });

    expect(router.navigate).toHaveBeenCalledWith(['/workspace']);
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('shows a danger toast when login fails', () => {
    component.form.patchValue({
      workspace: 'acme',
      email: 'user@test.com',
      password: 'wrong',
    });
    component.submit();

    httpMock
      .expectOne(`${API_BASE_URL}/auth/login`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(toastShow).toHaveBeenCalledWith(
      'Invalid workspace email or password.',
      { variant: 'danger' },
    );
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('shows a blocked account message when credentials are valid', () => {
    component.form.patchValue({
      workspace: 'acme',
      email: 'user@test.com',
      password: 'secret',
    });
    component.submit();

    httpMock.expectOne(`${API_BASE_URL}/auth/login`).flush(
      {
        message:
          'This workspace account is blocked. Contact your administrator.',
      },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(toastShow).toHaveBeenCalledWith(
      'This workspace account is blocked. Contact your administrator.',
      { variant: 'danger' },
    );
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('ignores duplicate submits while a request is in flight', () => {
    component.form.patchValue({
      workspace: 'acme',
      email: 'user@test.com',
      password: 'secret',
    });

    component.submit();
    component.submit();

    httpMock.expectOne(`${API_BASE_URL}/auth/login`);
    httpMock.expectNone(`${API_BASE_URL}/auth/login`);
  });

  it('uses a submit button so Enter submits the form', () => {
    const submit = fixture.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(submit).not.toBeNull();
    expect(submit.textContent).toContain('Join workspace');
  });

  it('puts admin access in the header next to documentation, not in the footer', () => {
    const header = fixture.nativeElement.querySelector(
      '.landing-header',
    ) as HTMLElement;
    const footer = fixture.nativeElement.querySelector(
      '.landing-footer',
    ) as HTMLElement;
    const headerAdmin = header.querySelector(
      'a[href="/admin/login"]',
    ) as HTMLAnchorElement;
    const headerDocs = header.querySelector(
      '.landing-header__docs',
    ) as HTMLAnchorElement;

    expect(headerAdmin).not.toBeNull();
    expect(headerAdmin.textContent).toContain('Admin');
    expect(headerDocs.textContent).toContain('Documentation');
    expect(headerDocs.getAttribute('href')).toBe('/docs');
    expect(footer.querySelector('a[href="/admin/login"]')).toBeNull();
    expect(footer.textContent).not.toContain('Admin sign-in');
  });
});
