import { HttpErrorResponse } from '@angular/common/http';

export const PROJECT_ALREADY_EXISTS_MESSAGE =
  'A project with this name already exists.';

export function resolveProjectCreateError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Could not create project. Try again.';
  }

  const body = error.error as { message?: string } | null;
  const message = typeof body?.message === 'string' ? body.message.trim() : '';

  if (message.length > 0) {
    return message;
  }

  if (error.status === 409) {
    return PROJECT_ALREADY_EXISTS_MESSAGE;
  }

  return 'Could not create project. Try again.';
}
