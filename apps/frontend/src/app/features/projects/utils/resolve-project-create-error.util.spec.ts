import { describe, expect, it } from 'vitest';

import {
  PROJECT_ALREADY_EXISTS_MESSAGE,
  PROJECT_VERSION_ALREADY_EXISTS_MESSAGE,
  resolveProjectCreateError,
  resolveProjectSpecPersistError,
} from './resolve-project-create-error.util';

describe('resolveProjectCreateError', () => {
  it('returns the API message when present', () => {
    const error = {
      status: 409,
      error: { message: PROJECT_ALREADY_EXISTS_MESSAGE },
    };

    expect(resolveProjectCreateError(error)).toBe(PROJECT_ALREADY_EXISTS_MESSAGE);
  });

  it('falls back to the duplicate-name message on 409 without body', () => {
    expect(resolveProjectCreateError({ status: 409 })).toBe(PROJECT_ALREADY_EXISTS_MESSAGE);
  });

  it('returns a generic message for unknown errors', () => {
    expect(resolveProjectCreateError(new Error('network'))).toBe(
      'Could not create project. Try again.',
    );
  });
});

describe('resolveProjectSpecPersistError', () => {
  it('says the version already exists on 409', () => {
    const error = {
      status: 409,
      error: { message: PROJECT_ALREADY_EXISTS_MESSAGE },
    };

    expect(resolveProjectSpecPersistError(error, 'Could not save API info.')).toBe(
      PROJECT_VERSION_ALREADY_EXISTS_MESSAGE,
    );
  });

  it('keeps the page fallback for other errors', () => {
    expect(resolveProjectSpecPersistError(new Error('network'), 'Could not save API info.')).toBe(
      'Could not save API info.',
    );
  });
});
