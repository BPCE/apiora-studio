import { Inject, Injectable } from '@nestjs/common';

import { GUIDELINE_PORT } from '@infrastructure/tokens/port.tokens';

import { GuidelineNotFoundError } from '../errors/guideline.error';

import type { GuidelinePort } from '../ports/guideline.port';

@Injectable()
export class DeleteGuidelineUseCase {
  constructor(
    @Inject(GUIDELINE_PORT) private readonly guidelinePort: GuidelinePort,
  ) {}

  async execute(id: string): Promise<void> {
    const deleted = await this.guidelinePort.deleteById(id);
    if (!deleted) {
      throw new GuidelineNotFoundError(id);
    }
  }
}
