import { Module } from '@nestjs/common';

import { GUIDELINE_PORT } from '@infrastructure/tokens/port.tokens';
import { AdminGuidelineController } from '@modules/guideline/api/controllers/admin-guideline.controller';
import { GuidelineController } from '@modules/guideline/api/controllers/guideline.controller';
import { CreateGuidelineUseCase } from '@modules/guideline/domain/use-cases/create-guideline.use-case';
import { DeleteGuidelineUseCase } from '@modules/guideline/domain/use-cases/delete-guideline.use-case';
import { ListGuidelinesUseCase } from '@modules/guideline/domain/use-cases/list-guidelines.use-case';
import { ReorderGuidelinesUseCase } from '@modules/guideline/domain/use-cases/reorder-guidelines.use-case';
import { UpdateGuidelineUseCase } from '@modules/guideline/domain/use-cases/update-guideline.use-case';
import { GuidelineAdapter } from '@modules/guideline/spi/adapters/guideline.adapter';

@Module({
  controllers: [AdminGuidelineController, GuidelineController],
  providers: [
    CreateGuidelineUseCase,
    DeleteGuidelineUseCase,
    ListGuidelinesUseCase,
    ReorderGuidelinesUseCase,
    UpdateGuidelineUseCase,
    GuidelineAdapter,
    {
      provide: GUIDELINE_PORT,
      useExisting: GuidelineAdapter,
    },
  ],
})
export class GuidelineModule {}
