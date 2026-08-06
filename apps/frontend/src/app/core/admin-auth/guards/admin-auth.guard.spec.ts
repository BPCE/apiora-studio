import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MaybeAsync, GuardResult, Router, UrlTree } from '@angular/router';
import { provideRouter } from '@angular/router';

import { AdminAuthService } from '../services/admin-auth.service';
import { adminAuthGuard } from './admin-auth.guard';

describe('adminAuthGuard', () => {
  const runGuard = (): MaybeAsync<GuardResult> =>
    TestBed.runInInjectionContext(() =>
      adminAuthGuard({} as never, {} as never),
    );

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AdminAuthService,
          useValue: { isAuthenticated: () => false },
        },
      ],
    });
  });

  it('allows navigation when admin is authenticated', () => {
    TestBed.overrideProvider(AdminAuthService, {
      useValue: { isAuthenticated: () => true },
    });

    expect(runGuard()).toBe(true);
  });

  it('redirects to admin login when not authenticated', () => {
    const tree = runGuard();

    expect(tree).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(tree as UrlTree)).toBe(
      '/admin/login',
    );
  });
});
