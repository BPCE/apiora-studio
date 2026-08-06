import type { LoginAuthRequestDto } from '@modules/auth/api/dtos/requests/login-auth-request.dto';
import type { LoginModel } from '@modules/auth/domain/models/login.model';

export class LoginAuthRequestMapper {
  static toModel(dto: LoginAuthRequestDto): LoginModel {
    return {
      email: dto.email,
      password: dto.password,
    };
  }
}
