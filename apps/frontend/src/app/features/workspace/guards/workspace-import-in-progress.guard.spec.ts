import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ToastService } from '@apiora/angular-ui';
import { describe, expect, it, vi } from 'vitest';

import {
  IMPORT_IN_PROGRESS_MESSAGE,
  workspaceImportInProgressGuard,
} from './workspace-import-in-progress.guard';

describe('workspaceImportInProgressGuard', () => {
  it('allows navigation when no import is running', () => {
    const toastShow = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    });

    const allowed = TestBed.runInInjectionContext(() =>
      workspaceImportInProgressGuard(
        { isImportInProgress: () => false } as never,
        {} as never,
        {} as never,
        {} as never,
      ),
    );

    expect(allowed).toBe(true);
    expect(toastShow).not.toHaveBeenCalled();
  });

  it('blocks navigation and shows a toast while importing', () => {
    const toastShow = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: ToastService, useValue: { show: toastShow } },
      ],
    });

    const allowed = TestBed.runInInjectionContext(() =>
      workspaceImportInProgressGuard(
        { isImportInProgress: () => true } as never,
        {} as never,
        {} as never,
        {} as never,
      ),
    );

    expect(allowed).toBe(false);
    expect(toastShow).toHaveBeenCalledWith(IMPORT_IN_PROGRESS_MESSAGE, { variant: 'warning' });
  });
});
