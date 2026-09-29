import type { AdminLoginRequestDto } from '@modules/admin-auth/api/dtos/requests/admin-login-request.dto';
import type { AdminLoginModel } from '@modules/admin-auth/domain/models/admin-login.model';

export class AdminLoginRequestMapper {
  static toModel(dto: AdminLoginRequestDto): AdminLoginModel {
    return {
      email: dto.email,
      password: dto.password,
    };
  }
}
