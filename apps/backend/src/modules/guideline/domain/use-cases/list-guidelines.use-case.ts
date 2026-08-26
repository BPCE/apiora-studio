import { Inject, Injectable } from '@nestjs/common';

import { GUIDELINE_PORT } from '@infrastructure/tokens/port.tokens';

import type { GuidelineModel } from '../models/guideline.model';
import type { GuidelinePort } from '../ports/guideline.port';

@Injectable()
export class ListGuidelinesUseCase {
  constructor(
    @Inject(GUIDELINE_PORT) private readonly guidelinePort: GuidelinePort,
  ) {}

  async execute(): Promise<GuidelineModel[]> {
    return this.guidelinePort.list();
  }
}
