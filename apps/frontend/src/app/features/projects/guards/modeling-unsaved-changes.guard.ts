import type { CanDeactivateFn } from '@angular/router';

/** Keep Modeling mounted until its serial save queue drains or the user explicitly leaves. */
export const modelingUnsavedChangesGuard: CanDeactivateFn<{
  canDeactivate: () => Promise<boolean>;
}> = (component) => component.canDeactivate();
