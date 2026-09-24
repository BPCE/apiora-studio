import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  UseFilters,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { API_VERSION } from '@common/consts/api.const';
import { ErrorResponseDto } from '@common/dtos/error-response.dto';
import { Workspace } from '@infrastructure/security/decorators';
import { ListInfoExtensionsResponseDto } from '@modules/info-extension/api/dtos/responses/list-info-extensions-response.dto';
import { InfoExtensionExceptionFilter } from '@modules/info-extension/api/filters/info-extension-exception.filter';
import { ListInfoExtensionsResponseMapper } from '@modules/info-extension/api/mappers/responses/list-info-extensions-response.mapper';
import { ListInfoExtensionsUseCase } from '@modules/info-extension/domain/use-cases/list-info-extensions.use-case';

import type { InfoExtensionModel } from '@modules/info-extension/domain/models/info-extension.model';

@Controller({ path: 'info-extensions', version: API_VERSION })
@ApiTags('Info extensions')
@ApiBearerAuth()
@Workspace()
@UseFilters(InfoExtensionExceptionFilter)
export class InfoExtensionController {
  constructor(
    private readonly listInfoExtensionsUseCase: ListInfoExtensionsUseCase,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List internal info x-extensions' })
  @ApiOkResponse({ type: ListInfoExtensionsResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async list(): Promise<ListInfoExtensionsResponseDto> {
    const items: InfoExtensionModel[] =
      await this.listInfoExtensionsUseCase.execute();
    return ListInfoExtensionsResponseMapper.toResponse(items);
  }
}
