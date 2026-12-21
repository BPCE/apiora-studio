import { OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE } from '@apiora/contracts';
export const PROJECT_ALREADY_EXISTS_MESSAGE =
  'A project with this name, spec version, and document version already exists.';

export const PROJECT_VERSION_ALREADY_EXISTS_MESSAGE = 'This version already exists.';

export const PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE =
  'Validation for this API is not configured yet. Please contact an administrator. ' +
  'Automatic save failed. Your local draft is preserved.';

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
  if (error instanceof Error && error.message === OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE)
    return error.message;
  if (asHttpError(error)?.status === 412)
    return 'This specification was changed elsewhere. Your draft is preserved. Reload or resolve the conflict before saving.';

  if (isProjectIdentityConflictError(error)) {
    return PROJECT_VERSION_ALREADY_EXISTS_MESSAGE;
  }

  const code = readHttpErrorCode(error);

  if (isRulesetVersionUnavailableError(error)) return PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE;

  if (code === 'SPEC_SAVE_IDENTITY_CONFLICT')
    return 'This save request conflicts with an earlier request. Your draft is preserved. Reload before retrying.';

  if (asHttpError(error)?.status === 409) return readHttpErrorMessage(error) || fallback;

  return fallback;
}

export function isProjectIdentityConflictError(error: unknown): boolean {
  const httpError = asHttpError(error);

  if (!httpError) {
    return false;
  }

  if (httpError.status !== 409) return false;

  const code = readHttpErrorCode(error);
  return code
    ? code === 'PROJECT_IDENTITY_CONFLICT'
    : readHttpErrorMessage(error) === PROJECT_ALREADY_EXISTS_MESSAGE;
}

/** Compatibility with servers predating error codes: match only these exact known refusals. */
export function isRulesetVersionUnavailableError(error: unknown): boolean {
  if (asHttpError(error)?.status !== 409) return false;

  const code = readHttpErrorCode(error);

  if (code) return code === 'RULESET_VERSION_UNAVAILABLE';

  return [
    'Promote an immutable ruleset version before enabling S3 saves',
    'Register and configure an immutable version of the selected ruleset before enabling S3 saves',
  ].includes(readHttpErrorMessage(error));
}

function readHttpErrorCode(error: unknown): string | undefined {
  const body = asHttpError(error)?.error;

  if (body && typeof body === 'object' && 'code' in body && typeof body.code === 'string')
    return body.code;

  return undefined;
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
