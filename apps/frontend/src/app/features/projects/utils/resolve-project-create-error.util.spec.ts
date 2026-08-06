import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  PROJECT_ALREADY_EXISTS_MESSAGE,
  resolveProjectCreateError,
} from './resolve-project-create-error.util';

describe('resolveProjectCreateError', () => {
  it('returns the API message when present', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: { message: PROJECT_ALREADY_EXISTS_MESSAGE },
    });

    expect(resolveProjectCreateError(error)).toBe(PROJECT_ALREADY_EXISTS_MESSAGE);
  });

  it('falls back to the duplicate-name message on 409 without body', () => {
    const error = new HttpErrorResponse({ status: 409 });

    expect(resolveProjectCreateError(error)).toBe(PROJECT_ALREADY_EXISTS_MESSAGE);
  });

  it('returns a generic message for unknown errors', () => {
    expect(resolveProjectCreateError(new Error('network'))).toBe(
      'Could not create project. Try again.',
    );
  });
});
