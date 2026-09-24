import type { InfoExtensionResponseDto } from '@modules/info-extension/api/dtos/responses/info-extension-response.dto';
import type { InfoExtensionModel } from '@modules/info-extension/domain/models/info-extension.model';

export class InfoExtensionResponseMapper {
  static toResponse(model: InfoExtensionModel): InfoExtensionResponseDto {
    return {
      id: model.id,
      key: model.key,
      value: model.value,
      createdAt: model.createdAt.toISOString(),
      updatedAt: model.updatedAt.toISOString(),
    };
  }
}
