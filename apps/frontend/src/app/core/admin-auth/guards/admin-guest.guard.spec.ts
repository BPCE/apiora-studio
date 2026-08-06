import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MaybeAsync, GuardResult, Router, UrlTree } from '@angular/router';
import { provideRouter } from '@angular/router';

import { AdminAuthService } from '../services/admin-auth.service';
import { adminGuestGuard } from './admin-guest.guard';

describe('adminGuestGuard', () => {
  const runGuard = (): MaybeAsync<GuardResult> =>
    TestBed.runInInjectionContext(() =>
      adminGuestGuard({} as never, {} as never),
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

  it('allows guests on admin login', () => {
    expect(runGuard()).toBe(true);
  });

  it('redirects authenticated admins to the shell', () => {
    TestBed.overrideProvider(AdminAuthService, {
      useValue: { isAuthenticated: () => true },
    });

    const tree = runGuard();

    expect(tree).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(tree as UrlTree)).toBe('/admin');
  });
});
