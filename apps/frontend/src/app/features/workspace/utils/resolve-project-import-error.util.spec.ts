import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  PROJECT_IMPORT_FAILED_MESSAGE,
  PROJECT_IMPORT_TOO_LARGE_MESSAGE,
  resolveProjectImportError,
} from './resolve-project-import-error.util';

describe('resolveProjectImportError', () => {
  it('maps 413 to a friendly too-large message', () => {
    const error = new HttpErrorResponse({
      status: 413,
      error: { message: 'request entity too large' },
    });

    expect(resolveProjectImportError(error)).toBe(PROJECT_IMPORT_TOO_LARGE_MESSAGE);
  });

  it('maps entity-too-large text body to the friendly message', () => {
    const error = new HttpErrorResponse({
      status: 500,
      error: 'request entity too large',
    });

    expect(resolveProjectImportError(error)).toBe(PROJECT_IMPORT_TOO_LARGE_MESSAGE);
  });

  it('returns the API message when present', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: { message: 'Invalid OpenAPI document' },
    });

    expect(resolveProjectImportError(error)).toBe('Invalid OpenAPI document');
  });

  it('returns a generic message for unknown errors', () => {
    expect(resolveProjectImportError(new Error('network'))).toBe(PROJECT_IMPORT_FAILED_MESSAGE);
  });
});
