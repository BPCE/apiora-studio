import type { CreateInfoExtensionRequestDto } from '@modules/info-extension/api/dtos/requests/create-info-extension-request.dto';
import type { CreateInfoExtensionModel } from '@modules/info-extension/domain/models/create-info-extension.model';

export class CreateInfoExtensionRequestMapper {
  static toModel(dto: CreateInfoExtensionRequestDto): CreateInfoExtensionModel {
    return {
      key: dto.key,
      value: dto.value,
    };
  }
}
