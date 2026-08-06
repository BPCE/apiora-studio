import { ProjectResponseMapper } from './project-response.mapper';

import type { ListProjectsResponseDto } from '@modules/project/api/dtos/responses/list-projects-response.dto';
import type { ListProjectsModel } from '@modules/project/domain/models/list-projects.model';

export class ListProjectsResponseMapper {
  static toResponse(
    projects: ListProjectsModel,
    page: number,
    limit: number,
  ): ListProjectsResponseDto {
    return {
      items: projects.items.map((project) =>
        ProjectResponseMapper.toResponse(project),
      ),
      page,
      limit,
      hasNext: projects.hasNext,
    };
  }
}
