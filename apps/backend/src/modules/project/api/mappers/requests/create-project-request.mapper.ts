import { DEFAULT_PROJECT_SPEC_VERSION } from '@common/consts/project.const';

import type { ProjectType } from '@common/consts/project.const';
import type { CreateProjectRequestDto } from '@modules/project/api/dtos/requests/create-project-request.dto';
import type { CreateProjectModel } from '@modules/project/domain/models/create-project.model';

export class CreateProjectRequestMapper {
  static toModel(
    workspaceId: string,
    dto: CreateProjectRequestDto,
  ): CreateProjectModel {
    return {
      workspaceId,
      title: dto.title,
      projectType: dto.projectType ?? ('rest' satisfies ProjectType),
      specVersion: dto.specVersion ?? DEFAULT_PROJECT_SPEC_VERSION,
    };
  }
}
