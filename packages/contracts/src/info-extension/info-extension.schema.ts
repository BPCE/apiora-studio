import * as z from 'zod';

import { dateTimeField, uuidField } from '../common/openapi';

export const INFO_EXTENSION_KEY_MAX = 128;
export const INFO_EXTENSION_VALUE_MAX = 8_000;

const EXTENSION_KEY_PATTERN = /^x-[a-zA-Z][a-zA-Z0-9._-]*$/i;
const JSON_LIKE_EXTENSION_VALUE =
  /^[[{]|^(true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/;

export const InfoExtensionKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(INFO_EXTENSION_KEY_MAX)
  .regex(EXTENSION_KEY_PATTERN, 'Key must start with x- (e.g. x-vendor-tag).');

export const InfoExtensionValueSchema = z
  .string()
  .trim()
  .min(1, 'Enter a value for this extension.')
  .max(INFO_EXTENSION_VALUE_MAX)
  .superRefine((value, ctx) => {
    if (!JSON_LIKE_EXTENSION_VALUE.test(value)) {
      return;
    }

    try {
      JSON.parse(value);
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter valid JSON or plain text.',
      });
    }
  });

export const InfoExtensionSchema = z.object({
  id: uuidField(),
  key: z.string().meta({ example: 'x-vendor-tag' }),
  value: z.string().meta({ example: 'billing' }),
  createdAt: dateTimeField(),
  updatedAt: dateTimeField(),
});

export type InfoExtension = z.infer<typeof InfoExtensionSchema>;
