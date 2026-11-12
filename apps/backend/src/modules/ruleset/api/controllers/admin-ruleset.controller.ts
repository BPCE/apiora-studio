import { RulesetVersionSchema } from '@apiora/contracts';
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
import { CreateRulesetRequestDto } from '@modules/ruleset/api/dtos/requests/create-ruleset-request.dto';
import { SyncRulesetRequestDto } from '@modules/ruleset/api/dtos/requests/sync-ruleset-request.dto';
import { UpdateRulesetRequestDto } from '@modules/ruleset/api/dtos/requests/update-ruleset-request.dto';
import { ListRulesetsResponseDto } from '@modules/ruleset/api/dtos/responses/list-rulesets-response.dto';
import { RulesetDetailResponseDto } from '@modules/ruleset/api/dtos/responses/ruleset-detail-response.dto';
import { RulesetExceptionFilter } from '@modules/ruleset/api/filters/ruleset-exception.filter';
import { CreateRulesetRequestMapper } from '@modules/ruleset/api/mappers/requests/create-ruleset-request.mapper';
import { UpdateRulesetRequestMapper } from '@modules/ruleset/api/mappers/requests/update-ruleset-request.mapper';
import { ListRulesetsResponseMapper } from '@modules/ruleset/api/mappers/responses/list-rulesets-response.mapper';
import { RulesetDetailResponseMapper } from '@modules/ruleset/api/mappers/responses/ruleset-detail-response.mapper';
import { CreateRulesetUseCase } from '@modules/ruleset/domain/use-cases/create-ruleset.use-case';
import { DeleteRulesetUseCase } from '@modules/ruleset/domain/use-cases/delete-ruleset.use-case';
import { GetRulesetUseCase } from '@modules/ruleset/domain/use-cases/get-ruleset.use-case';
import { ListRulesetsUseCase } from '@modules/ruleset/domain/use-cases/list-rulesets.use-case';
import { SyncRulesetUseCase } from '@modules/ruleset/domain/use-cases/sync-ruleset.use-case';
import { UpdateRulesetUseCase } from '@modules/ruleset/domain/use-cases/update-ruleset.use-case';

import { RulesetCatalogueService } from '../../domain/services/ruleset-catalogue.service';
import { PromoteRulesetRequestDto } from '../dtos/requests/promote-ruleset-request.dto';

import type { CreateRulesetModel } from '@modules/ruleset/domain/models/create-ruleset.model';
import type {
  RulesetDetailModel,
  RulesetModel,
} from '@modules/ruleset/domain/models/ruleset.model';
import type { UpdateRulesetModel } from '@modules/ruleset/domain/models/update-ruleset.model';

@Controller({ path: 'admin/rulesets', version: API_VERSION })
@ApiTags('Rulesets')
@ApiBearerAuth()
@Admin()
@UseFilters(RulesetExceptionFilter)
export class AdminRulesetController {
  constructor(
    private readonly createRulesetUseCase: CreateRulesetUseCase,
    private readonly deleteRulesetUseCase: DeleteRulesetUseCase,
    private readonly getRulesetUseCase: GetRulesetUseCase,
    private readonly listRulesetsUseCase: ListRulesetsUseCase,
    private readonly catalogue: RulesetCatalogueService,
    private readonly syncRulesetUseCase: SyncRulesetUseCase,
    private readonly updateRulesetUseCase: UpdateRulesetUseCase,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List Spectral rulesets in the admin catalogue' })
  @ApiOkResponse({ type: ListRulesetsResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async list(): Promise<ListRulesetsResponseDto> {
    const items: RulesetModel[] = await this.listRulesetsUseCase.execute();
    return ListRulesetsResponseMapper.toResponse(items);
  }

  @Get(':rulesetId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a ruleset including YAML content' })
  @ApiParam({ name: 'rulesetId', format: 'uuid' })
  @ApiOkResponse({ type: RulesetDetailResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async get(
    @Param('rulesetId', ParseUUIDPipe) rulesetId: string,
  ): Promise<RulesetDetailResponseDto> {
    const ruleset: RulesetDetailModel =
      await this.getRulesetUseCase.execute(rulesetId);
    return RulesetDetailResponseMapper.toResponse(ruleset);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a Spectral ruleset (YAML stored on disk)' })
  @ApiCreatedResponse({ type: RulesetDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async create(
    @Body() dto: CreateRulesetRequestDto,
  ): Promise<RulesetDetailResponseDto> {
    const model: CreateRulesetModel = CreateRulesetRequestMapper.toModel(dto);
    const ruleset: RulesetDetailModel =
      await this.createRulesetUseCase.execute(model);
    return RulesetDetailResponseMapper.toResponse(ruleset);
  }

  @Patch(':rulesetId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Update a ruleset metadata and/or re-import from Git (builtins cannot be updated)',
  })
  @ApiParam({ name: 'rulesetId', format: 'uuid' })
  @ApiOkResponse({ type: RulesetDetailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async update(
    @Param('rulesetId', ParseUUIDPipe) rulesetId: string,
    @Body() dto: UpdateRulesetRequestDto,
  ): Promise<RulesetDetailResponseDto> {
    const model: UpdateRulesetModel = UpdateRulesetRequestMapper.toModel(dto);
    const ruleset: RulesetDetailModel = await this.updateRulesetUseCase.execute(
      rulesetId,
      model,
    );
    return RulesetDetailResponseMapper.toResponse(ruleset);
  }

  @Post(':rulesetId/sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Build and store a candidate immutable bundle without promotion',
  })
  async sync(
    @Param('rulesetId', ParseUUIDPipe) rulesetId: string,
    @Body() dto: SyncRulesetRequestDto,
  ) {
    return RulesetVersionSchema.parse(
      await this.syncRulesetUseCase.execute(rulesetId, {
        gitToken: dto.gitToken,
      }),
    );
  }

  @Get(':rulesetId/versions')
  async versions(@Param('rulesetId', ParseUUIDPipe) rulesetId: string) {
    return (await this.catalogue.versions.list(rulesetId)).map((version) =>
      RulesetVersionSchema.parse(version),
    );
  }

  @Post(':rulesetId/promotions')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Promote a stored version and durably schedule relints',
  })
  async promote(
    @Param('rulesetId', ParseUUIDPipe) rulesetId: string,
    @Body() dto: PromoteRulesetRequestDto,
  ) {
    return this.catalogue.promote(rulesetId, dto.versionId, dto.makeDefault);
  }

  @Delete(':rulesetId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a ruleset (builtins cannot be deleted)',
  })
  @ApiParam({ name: 'rulesetId', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async delete(
    @Param('rulesetId', ParseUUIDPipe) rulesetId: string,
  ): Promise<void> {
    await this.deleteRulesetUseCase.execute(rulesetId);
  }
}
