import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MaybeAsync, GuardResult, Router, UrlTree } from '@angular/router';
import { provideRouter } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { guestGuard } from './guest.guard';

describe('guestGuard', () => {
  const runGuard = (): MaybeAsync<GuardResult> =>
    TestBed.runInInjectionContext(() =>
      guestGuard({} as never, {} as never),
    );

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => false },
        },
      ],
    });
  });

  it('allows guests on the landing route', () => {
    expect(runGuard()).toBe(true);
  });

  it('redirects authenticated users to workspace', () => {
    TestBed.overrideProvider(AuthService, {
      useValue: { isAuthenticated: () => true },
    });

    const tree = runGuard();

    expect(tree).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(tree as UrlTree)).toBe(
      '/workspace',
    );
  });
});
