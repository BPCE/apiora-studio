import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';

export const IMPORT_IN_PROGRESS_MESSAGE = 'Import in progress. Please wait until it finishes.';

export type ImportInProgressHost = {
  isImportInProgress(): boolean;
};

/** Blocks leaving the page while an OpenAPI import is still running. */
export const workspaceImportInProgressGuard: CanDeactivateFn<ImportInProgressHost> = (
  component,
) => {
  if (!component.isImportInProgress()) {
    return true;
  }

  inject(ToastService).show(IMPORT_IN_PROGRESS_MESSAGE, { variant: 'warning' });
  return false;
};
