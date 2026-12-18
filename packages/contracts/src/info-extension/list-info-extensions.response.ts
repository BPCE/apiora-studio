import * as z from 'zod';

import { InfoExtensionSchema } from './info-extension.schema';

export const ListInfoExtensionsResponseSchema = z.object({
  items: z.array(InfoExtensionSchema),
});

export type ListInfoExtensionsResponse = z.infer<
  typeof ListInfoExtensionsResponseSchema
>;
