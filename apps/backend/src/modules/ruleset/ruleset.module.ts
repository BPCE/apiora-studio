import { Module } from '@nestjs/common';
import { RULESET_PORT, RULESET_VERSION_PORT } from '@shared/tokens/port.tokens';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { getDb } from '@infrastructure/database/drizzle.client';
import { RulesetVersionAdapter } from '@infrastructure/database/ruleset-version.adapter';
import { StorageModule } from '@infrastructure/storage/storage.module';
import { AdminRulesetController } from '@modules/ruleset/api/controllers/admin-ruleset.controller';
import { RulesetController } from '@modules/ruleset/api/controllers/ruleset.controller';
import { SeedPlatformDefaultRulesetService } from '@modules/ruleset/domain/services/seed-platform-default-ruleset.service';
import { CreateRulesetUseCase } from '@modules/ruleset/domain/use-cases/create-ruleset.use-case';
import { DeleteRulesetUseCase } from '@modules/ruleset/domain/use-cases/delete-ruleset.use-case';
import { GetRulesetUseCase } from '@modules/ruleset/domain/use-cases/get-ruleset.use-case';
import { ListRulesetsUseCase } from '@modules/ruleset/domain/use-cases/list-rulesets.use-case';
import { SyncRulesetUseCase } from '@modules/ruleset/domain/use-cases/sync-ruleset.use-case';
import { UpdateRulesetUseCase } from '@modules/ruleset/domain/use-cases/update-ruleset.use-case';
import { RulesetAdapter } from '@modules/ruleset/spi/adapters/ruleset.adapter';

import { RulesetCatalogueService } from './domain/services/ruleset-catalogue.service';

@Module({
  imports: [StorageModule],
  controllers: [AdminRulesetController, RulesetController],
  providers: [
    RulesetCatalogueService,
    {
      provide: RULESET_VERSION_PORT,
      inject: [ConfigurationService],
      useFactory: (config: ConfigurationService) =>
        new RulesetVersionAdapter(getDb(), config.linterEngineId),
    },
    CreateRulesetUseCase,
    DeleteRulesetUseCase,
    GetRulesetUseCase,
    ListRulesetsUseCase,
    SyncRulesetUseCase,
    UpdateRulesetUseCase,
    SeedPlatformDefaultRulesetService,
    RulesetAdapter,
    {
      provide: RULESET_PORT,
      useExisting: RulesetAdapter,
    },
  ],
  exports: [RULESET_PORT, RULESET_VERSION_PORT],
})
export class RulesetModule {}
