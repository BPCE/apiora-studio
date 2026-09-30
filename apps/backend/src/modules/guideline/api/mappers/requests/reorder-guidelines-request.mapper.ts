import type { ReorderGuidelinesRequestDto } from '@modules/guideline/api/dtos/requests/reorder-guidelines-request.dto';

export class ReorderGuidelinesRequestMapper {
  static toIds(dto: ReorderGuidelinesRequestDto): string[] {
    return [...dto.ids];
  }
}
