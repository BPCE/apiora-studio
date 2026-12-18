import * as z from 'zod';

/**
 * UUID field that keeps Zod validation but emits a clean OpenAPI schema
 * (`type: string, format: uuid`) instead of the verbose generated `pattern`.
 */
export const uuidField = (example?: string) =>
  z.uuid().meta({ pattern: undefined, ...(example ? { example } : {}) });

/**
 * ISO date-time field with a clean OpenAPI schema (`format: date-time`),
 * dropping the verbose generated `pattern`.
 */
export const dateTimeField = () =>
  z.iso.datetime().meta({ pattern: undefined });

/**
 * Email field that keeps Zod validation but emits a clean OpenAPI schema
 * (`type: string, format: email`) without the verbose generated `pattern`.
 */
export const emailField = (example?: string) =>
  z.email().meta({ pattern: undefined, ...(example ? { example } : {}) });

/**
 * Positive integer field for OpenAPI without the noisy safe-integer
 * `maximum: 9007199254740991` bound that Zod adds for `.int()`.
 */
export const positiveIntField = (example: number) =>
  z.int().positive().meta({ maximum: undefined, example });

/**
 * Non-negative integer (count) field without the noisy safe-integer
 * `maximum: 9007199254740991` bound.
 */
export const countField = (example: number) =>
  z.int().nonnegative().meta({ maximum: undefined, example });
