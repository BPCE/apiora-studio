import type { PutProjectSpecRequestDto } from '@modules/project/api/dtos/requests/put-project-spec-request.dto';
import type { SaveProjectSpecModel } from '@modules/project/domain/models/save-project-spec.model';

export class PutProjectSpecRequestMapper {
  static toModel(
    workspaceId: string,
    projectId: string,
    dto: PutProjectSpecRequestDto,
  ): SaveProjectSpecModel {
    return {
      workspaceId,
      projectId,
      content: dto.content,
      saveRequestId: dto.saveRequestId,
    };
  }
}
