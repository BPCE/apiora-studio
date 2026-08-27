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
import { ListRulesetsResponseDto } from '@modules/ruleset/api/dtos/responses/list-rulesets-response.dto';
import { RulesetExceptionFilter } from '@modules/ruleset/api/filters/ruleset-exception.filter';
import { ListRulesetsResponseMapper } from '@modules/ruleset/api/mappers/responses/list-rulesets-response.mapper';
import { ListRulesetsUseCase } from '@modules/ruleset/domain/use-cases/list-rulesets.use-case';

import type { RulesetModel } from '@modules/ruleset/domain/models/ruleset.model';

@Controller({ path: 'rulesets', version: API_VERSION })
@ApiTags('Rulesets')
@ApiBearerAuth()
@Workspace()
@UseFilters(RulesetExceptionFilter)
export class RulesetController {
  constructor(private readonly listRulesetsUseCase: ListRulesetsUseCase) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'List Spectral rulesets available for project selection',
  })
  @ApiOkResponse({ type: ListRulesetsResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async list(): Promise<ListRulesetsResponseDto> {
    const items: RulesetModel[] = await this.listRulesetsUseCase.execute();
    return ListRulesetsResponseMapper.toResponse(items);
  }
}
