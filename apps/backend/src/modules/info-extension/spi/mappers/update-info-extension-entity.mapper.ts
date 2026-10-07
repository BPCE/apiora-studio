import type { UpdateInfoExtensionModel } from '@modules/info-extension/domain/models/update-info-extension.model';

export class UpdateInfoExtensionEntityMapper {
  static toEntity(model: UpdateInfoExtensionModel): {
    key: string;
    value: string;
    updatedAt: Date;
  } {
    return {
      key: model.key,
      value: model.value,
      updatedAt: new Date(),
    };
  }
}
