import type { AbstractControl, FormGroup } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import {
  optionalAbsoluteHttpUrlValidator,
  optionalExtensionKeyValidator,
  optionalExtensionValueValidator,
  optionalOpenApiServerUrlValidator,
  projectInfoFieldError,
  requiredTrimmedValidator,
} from './project-info-form.validators';

const mockControl = (
  value: unknown,
  parent?: Pick<FormGroup, 'get'>,
): AbstractControl => ({ value, parent }) as unknown as AbstractControl;

describe('requiredTrimmedValidator', () => {
  it('rejects empty and whitespace-only values', () => {
    expect(requiredTrimmedValidator(mockControl(''))).toEqual({ required: true });
    expect(requiredTrimmedValidator(mockControl('   '))).toEqual({ required: true });
  });

  it('accepts a non-empty title or version', () => {
    expect(requiredTrimmedValidator(mockControl('Customer Management'))).toBeNull();
    expect(requiredTrimmedValidator(mockControl('1.0.0'))).toBeNull();
  });
});

describe('projectInfoFieldError', () => {
  it('shows the OAS required message once the control is dirty', () => {
    const control = {
      value: '',
      dirty: true,
      touched: false,
      hasError: (key: string) => key === 'required',
    } as unknown as AbstractControl;

    expect(
      projectInfoFieldError(control, { required: 'Missing required "info.title".' }),
    ).toBe('Missing required "info.title".');
  });
});

describe('optionalOpenApiServerUrlValidator', () => {
  it('accepts empty, absolute, and relative URLs', () => {
    expect(optionalOpenApiServerUrlValidator(mockControl(''))).toBeNull();
    expect(
      optionalOpenApiServerUrlValidator(mockControl('https://api.example.com/v1')),
    ).toBeNull();
    expect(optionalOpenApiServerUrlValidator(mockControl('/v1'))).toBeNull();
  });

  it('rejects invalid server URLs', () => {
    expect(optionalOpenApiServerUrlValidator(mockControl('raeraera'))).toEqual({
      url: true,
    });
  });
});

describe('optionalAbsoluteHttpUrlValidator', () => {
  it('accepts https license URLs', () => {
    expect(
      optionalAbsoluteHttpUrlValidator(mockControl('https://opensource.org/licenses/MIT')),
    ).toBeNull();
  });

  it('rejects non-http URLs', () => {
    expect(optionalAbsoluteHttpUrlValidator(mockControl('/license'))).toEqual({
      url: true,
    });
  });
});

describe('optionalExtensionKeyValidator', () => {
  it('accepts x-prefixed extension keys', () => {
    expect(optionalExtensionKeyValidator(mockControl('x-vendor-tag'))).toBeNull();
  });

  it('rejects keys without x- prefix', () => {
    expect(optionalExtensionKeyValidator(mockControl('vendor-tag'))).toEqual({
      extensionKey: true,
    });
  });

  it('rejects invalid key characters', () => {
    expect(optionalExtensionKeyValidator(mockControl('x-bad key'))).toEqual({
      extensionKey: true,
    });
  });

  it('requires a key when value is set', () => {
    const parent = {
      get: (name: string) => (name === 'value' ? mockControl('billing') : null),
    };

    expect(optionalExtensionKeyValidator(mockControl('', parent))).toEqual({
      extensionKeyRequired: true,
    });
  });
});

describe('optionalExtensionValueValidator', () => {
  it('accepts plain text', () => {
    expect(optionalExtensionValueValidator(mockControl('billing'))).toBeNull();
  });

  it('requires a value when key is set', () => {
    const parent = {
      get: (name: string) =>
        name === 'key' ? mockControl('x-vendor-tag') : null,
    };

    expect(optionalExtensionValueValidator(mockControl('', parent))).toEqual({
      extensionValueRequired: true,
    });
  });

  it('accepts valid JSON', () => {
    expect(
      optionalExtensionValueValidator(mockControl('{"url":"https://a.test"}')),
    ).toBeNull();
  });

  it('rejects malformed JSON', () => {
    expect(optionalExtensionValueValidator(mockControl('{"url":'))).toEqual({
      extensionJson: true,
    });
  });
});
