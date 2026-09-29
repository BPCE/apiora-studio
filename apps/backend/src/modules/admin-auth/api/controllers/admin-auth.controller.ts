import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseFilters,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { API_VERSION } from '@common/consts/api.const';
import { ErrorResponseDto } from '@common/dtos/error-response.dto';
import { Public } from '@infrastructure/security/decorators';
import { AdminLoginRequestDto } from '@modules/admin-auth/api/dtos/requests/admin-login-request.dto';
import { AdminAuthResponseDto } from '@modules/admin-auth/api/dtos/responses/admin-auth-response.dto';
import { AdminAuthExceptionFilter } from '@modules/admin-auth/api/filters/admin-auth-exception.filter';
import { AdminLoginRequestMapper } from '@modules/admin-auth/api/mappers/requests/admin-login-request.mapper';
import { AdminAuthResponseMapper } from '@modules/admin-auth/api/mappers/responses/admin-auth-response.mapper';
import { AdminLoginUseCase } from '@modules/admin-auth/domain/use-cases/admin-login.use-case';

@Controller({ path: 'admin/auth', version: API_VERSION })
@ApiTags('Admin auth')
@UseFilters(AdminAuthExceptionFilter)
export class AdminAuthController {
  constructor(private readonly adminLoginUseCase: AdminLoginUseCase) {}

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate an admin account' })
  @ApiOkResponse({ type: AdminAuthResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async login(
    @Body() dto: AdminLoginRequestDto,
  ): Promise<AdminAuthResponseDto> {
    const model = AdminLoginRequestMapper.toModel(dto);
    const result = await this.adminLoginUseCase.execute(model);

    return AdminAuthResponseMapper.toResponse(result);
  }
}
