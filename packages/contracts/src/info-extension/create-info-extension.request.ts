import * as z from 'zod';

import {
  InfoExtensionKeySchema,
  InfoExtensionValueSchema,
} from './info-extension.schema';

export const CreateInfoExtensionRequestSchema = z
  .object({
    key: InfoExtensionKeySchema.meta({ example: 'x-vendor-tag' }),
    value: InfoExtensionValueSchema.meta({ example: 'billing' }),
  })
  .strict();

export type CreateInfoExtensionRequest = z.input<
  typeof CreateInfoExtensionRequestSchema
>;
