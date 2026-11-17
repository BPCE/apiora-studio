import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseFilters,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { API_VERSION } from '@common/consts/api.const';
import { ErrorResponseDto } from '@common/dtos/error-response.dto';
import { Workspace, WorkspaceId } from '@infrastructure/security/decorators';
import { CheckOasRequestDto } from '@modules/oas-check/api/dtos/requests/check-oas-request.dto';
import { CheckOasResponseDto } from '@modules/oas-check/api/dtos/responses/check-oas-response.dto';
import { OasCheckExceptionFilter } from '@modules/oas-check/api/filters/oas-check-exception.filter';
import { CheckOasUseCase } from '@modules/oas-check/domain/use-cases/check-oas.use-case';
import { GetOasCheckUseCase } from '@modules/oas-check/domain/use-cases/get-oas-check.use-case';

@Controller({ path: 'oas/check', version: API_VERSION })
@ApiTags('OAS Check')
@ApiBearerAuth()
@Workspace()
@UseFilters(OasCheckExceptionFilter)
export class OasCheckController {
  constructor(
    private readonly checkOasUseCase: CheckOasUseCase,
    private readonly getOasCheckUseCase: GetOasCheckUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Lint an OpenAPI document with a catalogue Spectral ruleset (same engine as the project journey)',
  })
  @ApiAcceptedResponse({ type: CheckOasResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async check(
    @WorkspaceId() workspaceId: string,
    @Body() dto: CheckOasRequestDto,
  ): Promise<CheckOasResponseDto> {
    return this.checkOasUseCase.execute(dto, workspaceId);
  }

  @Get(':jobId')
  @ApiOkResponse({ type: CheckOasResponseDto })
  async get(
    @WorkspaceId() workspaceId: string,
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
  ): Promise<CheckOasResponseDto> {
    return this.getOasCheckUseCase.execute(workspaceId, jobId);
  }
}
