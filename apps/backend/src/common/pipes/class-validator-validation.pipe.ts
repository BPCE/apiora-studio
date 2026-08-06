import { Injectable, ValidationPipe } from '@nestjs/common';

import type { ArgumentMetadata } from '@nestjs/common';

/**
 * class-validator ValidationPipe that ignores nestjs-zod DTOs.
 * Without this skip, `whitelist`/`forbidNonWhitelisted` would strip every
 * property of a Zod DTO (it carries no class-validator metadata) before the
 * global ZodValidationPipe gets a chance to parse it.
 */
@Injectable()
export class ClassValidatorValidationPipe extends ValidationPipe {
  override async transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): Promise<unknown> {
    const metatype = metadata.metatype as { isZodDto?: boolean } | undefined;
    if (metatype?.isZodDto) {
      return value;
    }

    return super.transform(value, metadata);
  }
}
