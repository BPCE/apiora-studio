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
import { ListGuidelinesResponseDto } from '@modules/guideline/api/dtos/responses/list-guidelines-response.dto';
import { GuidelineExceptionFilter } from '@modules/guideline/api/filters/guideline-exception.filter';
import { ListGuidelinesResponseMapper } from '@modules/guideline/api/mappers/responses/list-guidelines-response.mapper';
import { ListGuidelinesUseCase } from '@modules/guideline/domain/use-cases/list-guidelines.use-case';

import type { GuidelineModel } from '@modules/guideline/domain/models/guideline.model';

@Controller({ path: 'guidelines', version: API_VERSION })
@ApiTags('Guidelines')
@ApiBearerAuth()
@Workspace()
@UseFilters(GuidelineExceptionFilter)
export class GuidelineController {
  constructor(private readonly listGuidelinesUseCase: ListGuidelinesUseCase) {}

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
}
