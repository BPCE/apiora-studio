import { Module } from '@nestjs/common';
import { CHECK_JOB_PORT } from '@shared/tokens/port.tokens';

import { CheckJobAdapter } from '@infrastructure/lint/check-job.adapter';
import { StorageModule } from '@infrastructure/storage/storage.module';
import { OasCheckController } from '@modules/oas-check/api/controllers/oas-check.controller';
import { CheckOasUseCase } from '@modules/oas-check/domain/use-cases/check-oas.use-case';
import { GetOasCheckUseCase } from '@modules/oas-check/domain/use-cases/get-oas-check.use-case';
import { RulesetModule } from '@modules/ruleset/ruleset.module';

@Module({
  imports: [StorageModule, RulesetModule],
  controllers: [OasCheckController],
  providers: [
    CheckOasUseCase,
    GetOasCheckUseCase,
    CheckJobAdapter,
    { provide: CHECK_JOB_PORT, useExisting: CheckJobAdapter },
  ],
})
export class OasCheckModule {}
