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
import { LoginAuthRequestDto } from '@modules/auth/api/dtos/requests/login-auth-request.dto';
import { AuthResponseDto } from '@modules/auth/api/dtos/responses/auth-response.dto';
import { AuthExceptionFilter } from '@modules/auth/api/filters/auth-exception.filter';
import { LoginAuthRequestMapper } from '@modules/auth/api/mappers/requests/login-auth-request.mapper';
import { AuthResponseMapper } from '@modules/auth/api/mappers/responses/auth-response.mapper';
import { LoginUseCase } from '@modules/auth/domain/use-cases/login.use-case';

@Controller({ path: 'auth', version: API_VERSION })
@ApiTags('Auth')
@UseFilters(AuthExceptionFilter)
export class AuthController {
  constructor(private readonly loginUseCase: LoginUseCase) {}

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate a workspace account' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  async login(@Body() dto: LoginAuthRequestDto): Promise<AuthResponseDto> {
    const model = LoginAuthRequestMapper.toModel(dto);
    const result = await this.loginUseCase.execute(model);

    return AuthResponseMapper.toResponse(result);
  }
}
