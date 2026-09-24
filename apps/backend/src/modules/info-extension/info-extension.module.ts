import { Module } from '@nestjs/common';

import { INFO_EXTENSION_PORT } from '@infrastructure/tokens/port.tokens';
import { AdminInfoExtensionController } from '@modules/info-extension/api/controllers/admin-info-extension.controller';
import { InfoExtensionController } from '@modules/info-extension/api/controllers/info-extension.controller';
import { CreateInfoExtensionUseCase } from '@modules/info-extension/domain/use-cases/create-info-extension.use-case';
import { DeleteInfoExtensionUseCase } from '@modules/info-extension/domain/use-cases/delete-info-extension.use-case';
import { ListInfoExtensionsUseCase } from '@modules/info-extension/domain/use-cases/list-info-extensions.use-case';
import { UpdateInfoExtensionUseCase } from '@modules/info-extension/domain/use-cases/update-info-extension.use-case';
import { InfoExtensionAdapter } from '@modules/info-extension/spi/adapters/info-extension.adapter';

@Module({
  controllers: [AdminInfoExtensionController, InfoExtensionController],
  providers: [
    CreateInfoExtensionUseCase,
    DeleteInfoExtensionUseCase,
    ListInfoExtensionsUseCase,
    UpdateInfoExtensionUseCase,
    InfoExtensionAdapter,
    {
      provide: INFO_EXTENSION_PORT,
      useExisting: InfoExtensionAdapter,
    },
  ],
})
export class InfoExtensionModule {}
