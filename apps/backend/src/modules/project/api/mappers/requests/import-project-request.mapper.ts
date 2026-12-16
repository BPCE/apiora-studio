import type { ProjectType } from '@common/consts/project.const';
import type { ImportProjectRequestDto } from '@modules/project/api/dtos/requests/import-project-request.dto';
import type { ImportProjectModel } from '@modules/project/domain/models/import-project.model';

export class ImportProjectRequestMapper {
  static toModel(
    workspaceId: string,
    dto: ImportProjectRequestDto,
  ): ImportProjectModel {
    return {
      workspaceId,
      saveRequestId: dto.saveRequestId,
      content: dto.content,
      title: dto.title,
      projectId: dto.projectId,
      projectType: 'rest' satisfies ProjectType,
    };
  }
}
