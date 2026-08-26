import { Inject, Injectable } from '@nestjs/common';

import { GUIDELINE_PORT } from '@infrastructure/tokens/port.tokens';

import type { CreateGuidelineModel } from '../models/create-guideline.model';
import type { GuidelineModel } from '../models/guideline.model';
import type { GuidelinePort } from '../ports/guideline.port';

@Injectable()
export class CreateGuidelineUseCase {
  constructor(
    @Inject(GUIDELINE_PORT) private readonly guidelinePort: GuidelinePort,
  ) {}

  async execute(model: CreateGuidelineModel): Promise<GuidelineModel> {
    return this.guidelinePort.create(model);
  }
}
