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
  Put,
  UseFilters,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import { CreateGuidelineRequestDto } from '@modules/guideline/api/dtos/requests/create-guideline-request.dto';
import { ReorderGuidelinesRequestDto } from '@modules/guideline/api/dtos/requests/reorder-guidelines-request.dto';
import { UpdateGuidelineRequestDto } from '@modules/guideline/api/dtos/requests/update-guideline-request.dto';
import { GuidelineResponseDto } from '@modules/guideline/api/dtos/responses/guideline-response.dto';
import { ListGuidelinesResponseDto } from '@modules/guideline/api/dtos/responses/list-guidelines-response.dto';
import { GuidelineExceptionFilter } from '@modules/guideline/api/filters/guideline-exception.filter';
import { CreateGuidelineRequestMapper } from '@modules/guideline/api/mappers/requests/create-guideline-request.mapper';
import { ReorderGuidelinesRequestMapper } from '@modules/guideline/api/mappers/requests/reorder-guidelines-request.mapper';
import { UpdateGuidelineRequestMapper } from '@modules/guideline/api/mappers/requests/update-guideline-request.mapper';
import { GuidelineResponseMapper } from '@modules/guideline/api/mappers/responses/guideline-response.mapper';
import { ListGuidelinesResponseMapper } from '@modules/guideline/api/mappers/responses/list-guidelines-response.mapper';
import { CreateGuidelineUseCase } from '@modules/guideline/domain/use-cases/create-guideline.use-case';
import { DeleteGuidelineUseCase } from '@modules/guideline/domain/use-cases/delete-guideline.use-case';
import { ListGuidelinesUseCase } from '@modules/guideline/domain/use-cases/list-guidelines.use-case';
import { ReorderGuidelinesUseCase } from '@modules/guideline/domain/use-cases/reorder-guidelines.use-case';
import { UpdateGuidelineUseCase } from '@modules/guideline/domain/use-cases/update-guideline.use-case';

import type { CreateGuidelineModel } from '@modules/guideline/domain/models/create-guideline.model';
import type { GuidelineModel } from '@modules/guideline/domain/models/guideline.model';
import type { UpdateGuidelineModel } from '@modules/guideline/domain/models/update-guideline.model';

@Controller({ path: 'admin/guidelines', version: API_VERSION })
@ApiTags('Guidelines')
@ApiBearerAuth()
@Admin()
@UseFilters(GuidelineExceptionFilter)
export class AdminGuidelineController {
  constructor(
    private readonly createGuidelineUseCase: CreateGuidelineUseCase,
    private readonly deleteGuidelineUseCase: DeleteGuidelineUseCase,
    private readonly listGuidelinesUseCase: ListGuidelinesUseCase,
    private readonly reorderGuidelinesUseCase: ReorderGuidelinesUseCase,
    private readonly updateGuidelineUseCase: UpdateGuidelineUseCase,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List published API design guidelines' })
  @ApiOkResponse({ type: ListGuidelinesResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async list(): Promise<ListGuidelinesResponseDto> {
    const items: GuidelineModel[] = await this.listGuidelinesUseCase.execute();
    return ListGuidelinesResponseMapper.toResponse(items);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a guideline' })
  @ApiCreatedResponse({ type: GuidelineResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async create(
    @Body() dto: CreateGuidelineRequestDto,
  ): Promise<GuidelineResponseDto> {
    const model: CreateGuidelineModel =
      CreateGuidelineRequestMapper.toModel(dto);
    const guideline: GuidelineModel =
      await this.createGuidelineUseCase.execute(model);
    return GuidelineResponseMapper.toResponse(guideline);
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reorder guidelines (manual catalogue order)' })
  @ApiOkResponse({ type: ListGuidelinesResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async reorder(
    @Body() dto: ReorderGuidelinesRequestDto,
  ): Promise<ListGuidelinesResponseDto> {
    const ids = ReorderGuidelinesRequestMapper.toIds(dto);
    const items = await this.reorderGuidelinesUseCase.execute(ids);
    return ListGuidelinesResponseMapper.toResponse(items);
  }

  @Patch(':guidelineId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a guideline' })
  @ApiParam({ name: 'guidelineId', format: 'uuid' })
  @ApiOkResponse({ type: GuidelineResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async update(
    @Param('guidelineId', ParseUUIDPipe) guidelineId: string,
    @Body() dto: UpdateGuidelineRequestDto,
  ): Promise<GuidelineResponseDto> {
    const model: UpdateGuidelineModel =
      UpdateGuidelineRequestMapper.toModel(dto);
    const guideline: GuidelineModel = await this.updateGuidelineUseCase.execute(
      guidelineId,
      model,
    );
    return GuidelineResponseMapper.toResponse(guideline);
  }

  @Delete(':guidelineId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a guideline' })
  @ApiParam({ name: 'guidelineId', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async delete(
    @Param('guidelineId', ParseUUIDPipe) guidelineId: string,
  ): Promise<void> {
    await this.deleteGuidelineUseCase.execute(guidelineId);
  }
}
