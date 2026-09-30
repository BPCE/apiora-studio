import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseFilters,
} from '@nestjs/common';
import {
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
import { Workspace } from '@infrastructure/security/decorators';
import { CheckOasRequestDto } from '@modules/oas-check/api/dtos/requests/check-oas-request.dto';
import { CheckOasResponseDto } from '@modules/oas-check/api/dtos/responses/check-oas-response.dto';
import { OasCheckExceptionFilter } from '@modules/oas-check/api/filters/oas-check-exception.filter';
import { CheckOasRequestMapper } from '@modules/oas-check/api/mappers/requests/check-oas-request.mapper';
import { CheckOasResponseMapper } from '@modules/oas-check/api/mappers/responses/check-oas-response.mapper';
import { CheckOasUseCase } from '@modules/oas-check/domain/use-cases/check-oas.use-case';

@Controller({ path: 'oas/check', version: API_VERSION })
@ApiTags('OAS Check')
@ApiBearerAuth()
@Workspace()
@UseFilters(OasCheckExceptionFilter)
export class OasCheckController {
  constructor(private readonly checkOasUseCase: CheckOasUseCase) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Lint an OpenAPI document with a catalogue Spectral ruleset (same engine as the project journey)',
  })
  @ApiOkResponse({ type: CheckOasResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async check(@Body() dto: CheckOasRequestDto): Promise<CheckOasResponseDto> {
    const result = await this.checkOasUseCase.execute(
      CheckOasRequestMapper.toModel(dto),
    );
    return CheckOasResponseMapper.toResponse(result);
  }
}
