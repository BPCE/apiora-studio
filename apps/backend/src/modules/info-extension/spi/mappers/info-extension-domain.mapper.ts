import type { InfoExtensionModel } from '@modules/info-extension/domain/models/info-extension.model';
import type { InfoExtensionEntity } from '@modules/info-extension/spi/entities/info-extension.entity';

export class InfoExtensionDomainMapper {
  static toModel(entity: InfoExtensionEntity): InfoExtensionModel {
    return {
      id: entity.id,
      key: entity.key,
      value: entity.value,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
