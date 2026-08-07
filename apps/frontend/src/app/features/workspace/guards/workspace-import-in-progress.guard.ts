import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { ToastService } from '@apiora/angular-ui';

import type { WorkspacePage } from '../pages/workspace.page';

export const IMPORT_IN_PROGRESS_MESSAGE =
  'Import in progress. Please wait until it finishes.';

/** Blocks leaving the workspace dashboard while an OpenAPI import is still running. */
export const workspaceImportInProgressGuard: CanDeactivateFn<WorkspacePage> = (component) => {
  if (!component.isImportInProgress()) {
    return true;
  }

  inject(ToastService).show(IMPORT_IN_PROGRESS_MESSAGE, { variant: 'warning' });
  return false;
};
