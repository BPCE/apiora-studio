import * as z from 'zod';

export const AuthResponseSchema = z.object({
  token: z.string().meta({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  }),
});

export type AuthResponse = z.infer<typeof AuthResponseSchema>;
