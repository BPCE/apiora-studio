import { Module } from '@nestjs/common';

import { LintModule } from '@infrastructure/lint/lint.module';
import { OasCheckController } from '@modules/oas-check/api/controllers/oas-check.controller';
import { CheckOasUseCase } from '@modules/oas-check/domain/use-cases/check-oas.use-case';
import { RulesetModule } from '@modules/ruleset/ruleset.module';

@Module({
  imports: [LintModule, RulesetModule],
  controllers: [OasCheckController],
  providers: [CheckOasUseCase],
})
export class OasCheckModule {}
