export const PROJECT_ALREADY_EXISTS_MESSAGE =
  'A project with this name, spec version, and document version already exists.';

export const PROJECT_VERSION_ALREADY_EXISTS_MESSAGE = 'This version already exists.';

export function resolveProjectCreateError(error: unknown): string {
  const message = readHttpErrorMessage(error);
  if (message.length > 0) {
    return message;
  }

  if (isProjectIdentityConflictError(error)) {
    return PROJECT_ALREADY_EXISTS_MESSAGE;
  }

  return 'Could not create project. Try again.';
}

export function resolveProjectSpecPersistError(error: unknown, fallback: string): string {
  if (asHttpError(error)?.status === 412)
    return 'This specification was changed elsewhere. Your draft is preserved. Reload or resolve the conflict before saving.';
  if (isProjectIdentityConflictError(error)) {
    return PROJECT_VERSION_ALREADY_EXISTS_MESSAGE;
  }

  return fallback;
}

export function isProjectIdentityConflictError(error: unknown): boolean {
  const httpError = asHttpError(error);
  if (!httpError) {
    return false;
  }

  if (httpError.status === 409) {
    return true;
  }

  return readHttpErrorMessage(error) === PROJECT_ALREADY_EXISTS_MESSAGE;
}

function readHttpErrorMessage(error: unknown): string {
  const body = asHttpError(error)?.error;
  if (typeof body === 'string') {
    return body.trim();
  }

  if (body && typeof body === 'object' && 'message' in body) {
    const message = (body as { message?: unknown }).message;
    return typeof message === 'string' ? message.trim() : '';
  }

  return '';
}

function asHttpError(error: unknown): { status?: number; error?: unknown } | null {
  if (!error || typeof error !== 'object') {
    return null;
  }

  return error as { status?: number; error?: unknown };
}
