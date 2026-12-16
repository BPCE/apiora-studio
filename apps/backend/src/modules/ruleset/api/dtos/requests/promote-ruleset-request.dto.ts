import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class PromoteRulesetRequestDto extends createZodDto(
  z.object({
    versionId: z.uuid(),
    makeDefault: z.boolean().optional().default(false),
  }),
) {}
