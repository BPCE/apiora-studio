import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseFilters,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { API_VERSION } from '@common/consts/api.const';
import { ErrorResponseDto } from '@common/dtos/error-response.dto';
import { Admin } from '@infrastructure/security/decorators';
import { CreateInfoExtensionRequestDto } from '@modules/info-extension/api/dtos/requests/create-info-extension-request.dto';
import { UpdateInfoExtensionRequestDto } from '@modules/info-extension/api/dtos/requests/update-info-extension-request.dto';
import { InfoExtensionResponseDto } from '@modules/info-extension/api/dtos/responses/info-extension-response.dto';
import { ListInfoExtensionsResponseDto } from '@modules/info-extension/api/dtos/responses/list-info-extensions-response.dto';
import { InfoExtensionExceptionFilter } from '@modules/info-extension/api/filters/info-extension-exception.filter';
import { CreateInfoExtensionRequestMapper } from '@modules/info-extension/api/mappers/requests/create-info-extension-request.mapper';
import { UpdateInfoExtensionRequestMapper } from '@modules/info-extension/api/mappers/requests/update-info-extension-request.mapper';
import { InfoExtensionResponseMapper } from '@modules/info-extension/api/mappers/responses/info-extension-response.mapper';
import { ListInfoExtensionsResponseMapper } from '@modules/info-extension/api/mappers/responses/list-info-extensions-response.mapper';
import { CreateInfoExtensionUseCase } from '@modules/info-extension/domain/use-cases/create-info-extension.use-case';
import { DeleteInfoExtensionUseCase } from '@modules/info-extension/domain/use-cases/delete-info-extension.use-case';
import { ListInfoExtensionsUseCase } from '@modules/info-extension/domain/use-cases/list-info-extensions.use-case';
import { UpdateInfoExtensionUseCase } from '@modules/info-extension/domain/use-cases/update-info-extension.use-case';

import type { CreateInfoExtensionModel } from '@modules/info-extension/domain/models/create-info-extension.model';
import type { InfoExtensionModel } from '@modules/info-extension/domain/models/info-extension.model';
import type { UpdateInfoExtensionModel } from '@modules/info-extension/domain/models/update-info-extension.model';

@Controller({ path: 'admin/info-extensions', version: API_VERSION })
@ApiTags('Info extensions')
@ApiBearerAuth()
@Admin()
@UseFilters(InfoExtensionExceptionFilter)
export class AdminInfoExtensionController {
  constructor(
    private readonly createInfoExtensionUseCase: CreateInfoExtensionUseCase,
    private readonly deleteInfoExtensionUseCase: DeleteInfoExtensionUseCase,
    private readonly listInfoExtensionsUseCase: ListInfoExtensionsUseCase,
    private readonly updateInfoExtensionUseCase: UpdateInfoExtensionUseCase,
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

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an internal info x-extension' })
  @ApiCreatedResponse({ type: InfoExtensionResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async create(
    @Body() dto: CreateInfoExtensionRequestDto,
  ): Promise<InfoExtensionResponseDto> {
    const model: CreateInfoExtensionModel =
      CreateInfoExtensionRequestMapper.toModel(dto);
    const extension: InfoExtensionModel =
      await this.createInfoExtensionUseCase.execute(model);
    return InfoExtensionResponseMapper.toResponse(extension);
  }

  @Patch(':infoExtensionId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update an internal info x-extension' })
  @ApiParam({ name: 'infoExtensionId', format: 'uuid' })
  @ApiOkResponse({ type: InfoExtensionResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async update(
    @Param('infoExtensionId', ParseUUIDPipe) infoExtensionId: string,
    @Body() dto: UpdateInfoExtensionRequestDto,
  ): Promise<InfoExtensionResponseDto> {
    const model: UpdateInfoExtensionModel =
      UpdateInfoExtensionRequestMapper.toModel(dto);
    const extension: InfoExtensionModel =
      await this.updateInfoExtensionUseCase.execute(infoExtensionId, model);
    return InfoExtensionResponseMapper.toResponse(extension);
  }

  @Delete(':infoExtensionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an internal info x-extension' })
  @ApiParam({ name: 'infoExtensionId', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async delete(
    @Param('infoExtensionId', ParseUUIDPipe) infoExtensionId: string,
  ): Promise<void> {
    await this.deleteInfoExtensionUseCase.execute(infoExtensionId);
  }
}
