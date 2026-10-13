import { HttpErrorResponse } from '@angular/common/http';

/** Keep in sync with OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE in @apiora/contracts. */
export const PROJECT_IMPORT_TOO_LARGE_MESSAGE =
  'This OpenAPI document is too large for Apiora (max 20,000 lines or 500,000 characters). Split or simplify the contract before continuing.';

export const PROJECT_IMPORT_FAILED_MESSAGE =
  'Could not import OpenAPI file. Try again.';

function isEntityTooLargeMessage(message: string): boolean {
  return /entity too large|too large for apiora|payload too large/i.test(message);
}

function looksLikeHtmlErrorPage(message: string): boolean {
  return /<!DOCTYPE|<html[\s>]|502 Bad Gateway|504 Gateway|nginx/i.test(message);
}

function readErrorBodyMessage(error: HttpErrorResponse): string | null {
  const body = error.error as { message?: unknown } | string | null;

  if (typeof body === 'string' && body.trim().length > 0) {
    return body.trim();
  }

  if (body && typeof body === 'object' && typeof body.message === 'string') {
    const message = body.message.trim();
    return message.length > 0 ? message : null;
  }

  return null;
}

export function resolveProjectImportError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return PROJECT_IMPORT_FAILED_MESSAGE;
  }

  if (error.status === 413 || error.status === 502 || error.status === 504) {
    return PROJECT_IMPORT_TOO_LARGE_MESSAGE;
  }

  const message = readErrorBodyMessage(error);
  if (!message) {
    return PROJECT_IMPORT_FAILED_MESSAGE;
  }

  if (looksLikeHtmlErrorPage(message) || isEntityTooLargeMessage(message)) {
    return PROJECT_IMPORT_TOO_LARGE_MESSAGE;
  }

  return message;
}
