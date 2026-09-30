import { Inject, Injectable } from '@nestjs/common';

import { GUIDELINE_PORT } from '@infrastructure/tokens/port.tokens';

import { GuidelineValidationError } from '../errors/guideline.error';

import type { GuidelineModel } from '../models/guideline.model';
import type { GuidelinePort } from '../ports/guideline.port';

@Injectable()
export class ReorderGuidelinesUseCase {
  constructor(
    @Inject(GUIDELINE_PORT) private readonly guidelinePort: GuidelinePort,
  ) {}

  async execute(ids: string[]): Promise<GuidelineModel[]> {
    const current = await this.guidelinePort.list();
    const currentIds = current.map((item) => item.id);
    const currentSet = new Set(currentIds);
    const incomingSet = new Set(ids);

    const isCompletePermutation =
      ids.length === currentIds.length &&
      incomingSet.size === ids.length &&
      ids.every((id) => currentSet.has(id));

    if (!isCompletePermutation) {
      throw new GuidelineValidationError(
        'Reorder must include each existing guideline id exactly once.',
      );
    }

    return this.guidelinePort.reorder(ids);
  }
}
