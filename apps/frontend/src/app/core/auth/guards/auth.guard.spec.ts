import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MaybeAsync, GuardResult, Router, UrlTree } from '@angular/router';
import { provideRouter } from '@angular/router';

import { AuthService } from '../services/auth.service';
import { authGuard } from './auth.guard';

describe('authGuard', () => {
  const runGuard = (): MaybeAsync<GuardResult> =>
    TestBed.runInInjectionContext(() =>
      authGuard({} as never, {} as never),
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

  it('allows navigation when the user is authenticated', () => {
    TestBed.overrideProvider(AuthService, {
      useValue: { isAuthenticated: () => true },
    });

    expect(runGuard()).toBe(true);
  });

  it('redirects to landing when the user is not authenticated', () => {
    const tree = runGuard();

    expect(tree).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(tree as UrlTree)).toBe('/');
  });
});
