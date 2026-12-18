import * as z from 'zod';

export const AdminAuthResponseSchema = z.object({
  token: z.string().meta({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  }),
});

export type AdminAuthResponse = z.infer<typeof AdminAuthResponseSchema>;
