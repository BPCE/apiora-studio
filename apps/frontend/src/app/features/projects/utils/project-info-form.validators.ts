import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

const EXTENSION_KEY_BODY = /^[a-zA-Z][a-zA-Z0-9._-]*$/;
const JSON_LIKE_EXTENSION_VALUE =
  /^[[{]|^(true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/;

/** Required OpenAPI string: empty or whitespace-only fails. */
export const requiredTrimmedValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  if (String(control.value ?? '').trim()) {
    return null;
  }
  return { required: true };
};

/** Optional OpenAPI server URL: absolute URL or root-relative path. */
export const optionalOpenApiServerUrlValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = String(control.value ?? '').trim();
  if (!value) {
    return null;
  }

  if (/\s/.test(value)) {
    return { url: true };
  }

  if (value.startsWith('/')) {
    return null;
  }

  try {
    new URL(value);
    return null;
  } catch {
    return { url: true };
  }
};

/** Optional absolute http(s) URL (license link). */
export const optionalAbsoluteHttpUrlValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const value = String(control.value ?? '').trim();
  if (!value) {
    return null;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { url: true };
    }
    return null;
  } catch {
    return { url: true };
  }
};

/** Optional info x-extension key (must start with `x-`). */
export const optionalExtensionKeyValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const raw = String(control.value ?? '').trim();
  const siblingValue = String(control.parent?.get('value')?.value ?? '').trim();

  if (!raw) {
    if (siblingValue) {
      return { extensionKeyRequired: true };
    }
    return null;
  }

  if (!/^x-/i.test(raw)) {
    return { extensionKey: true };
  }

  const body = raw.replace(/^x-/i, '');
  if (!EXTENSION_KEY_BODY.test(body)) {
    return { extensionKey: true };
  }

  return null;
};

/** Optional extension value: required when key is set; JSON-like values must parse. */
export const optionalExtensionValueValidator: ValidatorFn = (
  control: AbstractControl,
): ValidationErrors | null => {
  const trimmed = String(control.value ?? '').trim();
  const siblingKey = String(control.parent?.get('key')?.value ?? '').trim();

  if (siblingKey && !trimmed) {
    return { extensionValueRequired: true };
  }

  if (!trimmed || !JSON_LIKE_EXTENSION_VALUE.test(trimmed)) {
    return null;
  }

  try {
    JSON.parse(trimmed);
    return null;
  } catch {
    return { extensionJson: true };
  }
};

export const projectInfoFieldError = (
  control: AbstractControl | null | undefined,
  messages: Record<string, string>,
): string => {
  if (!control || (!control.dirty && !control.touched)) {
    return '';
  }

  for (const [errorKey, message] of Object.entries(messages)) {
    if (control.hasError(errorKey)) {
      return message;
    }
  }

  return '';
};
