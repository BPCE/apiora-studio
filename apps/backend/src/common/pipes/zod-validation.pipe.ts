import { BadRequestException } from '@nestjs/common';
import { createZodValidationPipe } from 'nestjs-zod';

import type { PipeTransform, Type } from '@nestjs/common';
import type { ZodError } from 'zod';

/**
 * Zod validation pipe that mirrors the previous class-validator error contract:
 * `{ statusCode, message: string[], error }`. This keeps API consumers (and the
 * frontend error handling) receiving a `message` array of human-readable issues
 * instead of nestjs-zod's default `{ message: 'Validation failed', errors }`.
 */
export const ZodValidationPipe: Type<PipeTransform> = createZodValidationPipe({
  createValidationException: (error: unknown) =>
    new BadRequestException({
      statusCode: 400,
      message: (error as ZodError).issues.map((issue) => issue.message),
      error: 'Bad Request',
    }),
});
