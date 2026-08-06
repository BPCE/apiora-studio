import type { ProjectSpecResponseDto } from '@modules/project/api/dtos/responses/project-spec-response.dto';
import type { ProjectSpecModel } from '@modules/project/domain/models/project-spec.model';

export class ProjectSpecResponseMapper {
  static toResponse(spec: ProjectSpecModel): ProjectSpecResponseDto {
    return {
      format: spec.format,
      content: spec.content,
    };
  }
}
