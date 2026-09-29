import type { AdminAuthResponseDto } from '@modules/admin-auth/api/dtos/responses/admin-auth-response.dto';
import type { AdminAuthResultModel } from '@modules/admin-auth/domain/models/admin-auth-result.model';

export class AdminAuthResponseMapper {
  static toResponse(result: AdminAuthResultModel): AdminAuthResponseDto {
    return {
      token: result.token,
    };
  }
}
