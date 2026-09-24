import type { ListInfoExtensionsResponseDto } from '@modules/info-extension/api/dtos/responses/list-info-extensions-response.dto';
import type { InfoExtensionModel } from '@modules/info-extension/domain/models/info-extension.model';

export class ListInfoExtensionsResponseMapper {
  static toResponse(
    items: InfoExtensionModel[],
  ): ListInfoExtensionsResponseDto {
    return {
      items: items.map((model) => ({
        id: model.id,
        key: model.key,
        value: model.value,
        createdAt: model.createdAt.toISOString(),
        updatedAt: model.updatedAt.toISOString(),
      })),
    };
  }
}
