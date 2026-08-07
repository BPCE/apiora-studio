import { HttpErrorResponse } from '@angular/common/http';

export const PROJECT_IMPORT_TOO_LARGE_MESSAGE =
  'OpenAPI file is too large to import. Try a smaller file.';

export const PROJECT_IMPORT_FAILED_MESSAGE =
  'Could not import OpenAPI file. Try again.';

function isEntityTooLargeMessage(message: string): boolean {
  return /entity too large/i.test(message);
}

export function resolveProjectImportError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return PROJECT_IMPORT_FAILED_MESSAGE;
  }

  if (error.status === 413) {
    return PROJECT_IMPORT_TOO_LARGE_MESSAGE;
  }

  const body = error.error as { message?: string } | string | null;

  if (typeof body === 'string' && body.trim().length > 0) {
    const message = body.trim();
    if (isEntityTooLargeMessage(message)) {
      return PROJECT_IMPORT_TOO_LARGE_MESSAGE;
    }
    return message;
  }

  if (body && typeof body === 'object' && typeof body.message === 'string') {
    const message = body.message.trim();
    if (message.length > 0) {
      if (isEntityTooLargeMessage(message)) {
        return PROJECT_IMPORT_TOO_LARGE_MESSAGE;
      }
      return message;
    }
  }

  return PROJECT_IMPORT_FAILED_MESSAGE;
}
