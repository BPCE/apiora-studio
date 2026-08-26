import { Inject, Injectable } from '@nestjs/common';

import { GUIDELINE_PORT } from '@infrastructure/tokens/port.tokens';

import { GuidelineNotFoundError } from '../errors/guideline.error';

import type { GuidelineModel } from '../models/guideline.model';
import type { UpdateGuidelineModel } from '../models/update-guideline.model';
import type { GuidelinePort } from '../ports/guideline.port';

@Injectable()
export class UpdateGuidelineUseCase {
  constructor(
    @Inject(GUIDELINE_PORT) private readonly guidelinePort: GuidelinePort,
  ) {}

  async execute(
    id: string,
    model: UpdateGuidelineModel,
  ): Promise<GuidelineModel> {
    const updated = await this.guidelinePort.update(id, model);
    if (!updated) {
      throw new GuidelineNotFoundError(id);
    }
    return updated;
  }
}
