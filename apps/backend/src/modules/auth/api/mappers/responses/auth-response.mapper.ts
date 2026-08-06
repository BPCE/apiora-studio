import type { AuthResponseDto } from '@modules/auth/api/dtos/responses/auth-response.dto';
import type { AuthResultModel } from '@modules/auth/domain/models/auth-result.model';

export class AuthResponseMapper {
  static toResponse(result: AuthResultModel): AuthResponseDto {
    return {
      token: result.token,
    };
  }
}
