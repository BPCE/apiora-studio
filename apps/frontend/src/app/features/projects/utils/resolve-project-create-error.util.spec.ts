import { describe, expect, it } from 'vitest';

import {
  isProjectIdentityConflictError,
  PROJECT_ALREADY_EXISTS_MESSAGE,
  PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE,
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

  it('does not invent a duplicate identity for a 409 without body', () => {
    expect(resolveProjectCreateError({ status: 409 })).toBe('Could not create project. Try again.');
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

describe('409 error identities', () => {
  it('recognizes explicit identity conflicts and the historical exact message only', () => {
    expect(
      isProjectIdentityConflictError({ status: 409, error: { code: 'PROJECT_IDENTITY_CONFLICT' } }),
    ).toBe(true);
    expect(
      isProjectIdentityConflictError({
        status: 409,
        error: { message: PROJECT_ALREADY_EXISTS_MESSAGE },
      }),
    ).toBe(true);
    expect(
      isProjectIdentityConflictError({
        status: 500,
        error: { message: PROJECT_ALREADY_EXISTS_MESSAGE },
      }),
    ).toBe(false);
  });

  it.each([
    ['RULESET_VERSION_UNAVAILABLE', PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE],
    ['SPEC_SAVE_IDENTITY_CONFLICT', 'save request conflicts with an earlier request'],
  ])('does not mark info.version for %s', (code, message) => {
    const error = { status: 409, error: { code, message: 'Backend reason' } };
    expect(isProjectIdentityConflictError(error)).toBe(false);
    expect(resolveProjectSpecPersistError(error, 'Could not save.')).toContain(message);
    expect(resolveProjectSpecPersistError(error, 'Could not save.')).toContain(
      code === 'RULESET_VERSION_UNAVAILABLE'
        ? 'brouillon local est conservé'
        : 'draft is preserved',
    );
  });

  it('maps the exact legacy ruleset refusal and uses the fallback without a body', () => {
    const error = {
      status: 409,
      error: { message: 'Promote an immutable ruleset version before enabling S3 saves' },
    };
    expect(isProjectIdentityConflictError(error)).toBe(false);
    expect(resolveProjectSpecPersistError(error, 'Could not save.')).toBe(
      PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE,
    );
    expect(resolveProjectSpecPersistError({ status: 409 }, 'Could not save.')).toBe(
      'Could not save.',
    );
  });

  it('does not confuse an explicit non-identity code with the historical identity message', () => {
    expect(
      isProjectIdentityConflictError({
        status: 409,
        error: { code: 'SPEC_SAVE_IDENTITY_CONFLICT', message: PROJECT_ALREADY_EXISTS_MESSAGE },
      }),
    ).toBe(false);
  });

  it('still reports a stale revision without marking the document version', () => {
    const error = { status: 412, error: { code: 'SPEC_REVISION_CONFLICT' } };
    expect(isProjectIdentityConflictError(error)).toBe(false);
    expect(resolveProjectSpecPersistError(error, 'Could not save.')).toContain('changed elsewhere');
  });
});

describe('ruleset autosave configuration messages', () => {
  it('uses the stable code regardless of the server wording', () => {
    expect(
      resolveProjectSpecPersistError(
        {
          status: 409,
          error: { code: 'RULESET_VERSION_UNAVAILABLE', message: 'Internal wording changed' },
        },
        'fallback',
      ),
    ).toBe(PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE);
    expect(PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE).toContain(
      "La validation de cette API n'est pas encore configurée. Veuillez contacter l'administrateur.",
    );
    expect(PROJECT_RULESET_CONFIGURATION_ERROR_MESSAGE).toContain(
      'La sauvegarde automatique a échoué.',
    );
  });

  it('does not classify an unrelated 409 as configuration or version collision', () => {
    const error = { status: 409, error: { code: 'OTHER_CONFLICT', message: 'Another conflict' } };
    expect(isProjectIdentityConflictError(error)).toBe(false);
    expect(resolveProjectSpecPersistError(error, 'fallback')).toBe('Another conflict');
  });
});
