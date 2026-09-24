import type { UpdateInfoExtensionRequestDto } from '@modules/info-extension/api/dtos/requests/update-info-extension-request.dto';
import type { UpdateInfoExtensionModel } from '@modules/info-extension/domain/models/update-info-extension.model';

export class UpdateInfoExtensionRequestMapper {
  static toModel(dto: UpdateInfoExtensionRequestDto): UpdateInfoExtensionModel {
    return {
      key: dto.key,
      value: dto.value,
    };
  }
}
