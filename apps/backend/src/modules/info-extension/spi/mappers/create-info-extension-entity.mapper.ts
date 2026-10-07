import type { CreateInfoExtensionModel } from '@modules/info-extension/domain/models/create-info-extension.model';
import type { CreateInfoExtensionEntity } from '@modules/info-extension/spi/entities/info-extension.entity';

export class CreateInfoExtensionEntityMapper {
  static toEntity(model: CreateInfoExtensionModel): CreateInfoExtensionEntity {
    return {
      key: model.key,
      value: model.value,
    };
  }
}
