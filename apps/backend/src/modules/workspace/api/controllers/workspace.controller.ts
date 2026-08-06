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
  Query,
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
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { API_VERSION } from '@common/consts/api.const';
import {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  MAX_LIMIT,
} from '@common/consts/pagination.const';
import { ErrorResponseDto } from '@common/dtos/error-response.dto';
import { ParsePositiveIntWithDefaultPipe } from '@common/pipes/parse-positive-int-with-default.pipe';
import { Admin } from '@infrastructure/security/decorators';
import { CreateWorkspaceRequestDto } from '@modules/workspace/api/dtos/requests/create-workspace-request.dto';
import { ResetWorkspacePasswordRequestDto } from '@modules/workspace/api/dtos/requests/reset-workspace-password-request.dto';
import { UpdateWorkspaceStatusRequestDto } from '@modules/workspace/api/dtos/requests/update-workspace-status-request.dto';
import { CreateWorkspaceResponseDto } from '@modules/workspace/api/dtos/responses/create-workspace-response.dto';
import { ListWorkspacesResponseDto } from '@modules/workspace/api/dtos/responses/list-workspaces-response.dto';
import { WorkspaceExceptionFilter } from '@modules/workspace/api/filters/workspace-exception.filter';
import { CreateWorkspaceRequestMapper } from '@modules/workspace/api/mappers/requests/create-workspace-request.mapper';
import { ResetWorkspacePasswordRequestMapper } from '@modules/workspace/api/mappers/requests/reset-workspace-password-request.mapper';
import { UpdateWorkspaceStatusRequestMapper } from '@modules/workspace/api/mappers/requests/update-workspace-status-request.mapper';
import { CreateWorkspaceResponseMapper } from '@modules/workspace/api/mappers/responses/create-workspace-response.mapper';
import { ListWorkspacesResponseMapper } from '@modules/workspace/api/mappers/responses/list-workspaces-response.mapper';
import { CreateWorkspaceUseCase } from '@modules/workspace/domain/use-cases/create-workspace.use-case';
import { DeleteWorkspaceUseCase } from '@modules/workspace/domain/use-cases/delete-workspace.use-case';
import { ListWorkspacesUseCase } from '@modules/workspace/domain/use-cases/list-workspaces.use-case';
import { ResetWorkspacePasswordUseCase } from '@modules/workspace/domain/use-cases/reset-workspace-password.use-case';
import { UpdateWorkspaceStatusUseCase } from '@modules/workspace/domain/use-cases/update-workspace-status.use-case';

import type { CreateWorkspaceModel } from '@modules/workspace/domain/models/create-workspace.model';
import type { ListWorkspacesModel } from '@modules/workspace/domain/models/list-workspaces.model';
import type { WorkspaceModel } from '@modules/workspace/domain/models/workspace.model';

@Controller({ path: 'workspaces', version: API_VERSION })
@ApiTags('Workspaces')
@ApiBearerAuth()
@Admin()
@UseFilters(WorkspaceExceptionFilter)
export class WorkspaceController {
  constructor(
    private readonly createWorkspaceUseCase: CreateWorkspaceUseCase,
    private readonly deleteWorkspaceUseCase: DeleteWorkspaceUseCase,
    private readonly listWorkspacesUseCase: ListWorkspacesUseCase,
    private readonly resetWorkspacePasswordUseCase: ResetWorkspacePasswordUseCase,
    private readonly updateWorkspaceStatusUseCase: UpdateWorkspaceStatusUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a workspace' })
  @ApiCreatedResponse({ type: CreateWorkspaceResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async create(
    @Body() dto: CreateWorkspaceRequestDto,
  ): Promise<CreateWorkspaceResponseDto> {
    const model: CreateWorkspaceModel =
      CreateWorkspaceRequestMapper.toModel(dto);
    const workspace: WorkspaceModel =
      await this.createWorkspaceUseCase.execute(model);

    return CreateWorkspaceResponseMapper.toResponse(workspace);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List workspaces' })
  @ApiQuery({ name: 'page', required: false, example: DEFAULT_PAGE })
  @ApiQuery({ name: 'limit', required: false, example: DEFAULT_LIMIT })
  @ApiOkResponse({ type: ListWorkspacesResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async list(
    @Query('page', new ParsePositiveIntWithDefaultPipe(DEFAULT_PAGE))
    page: number = DEFAULT_PAGE,
    @Query('limit', new ParsePositiveIntWithDefaultPipe(DEFAULT_LIMIT))
    requestedLimit: number = DEFAULT_LIMIT,
  ): Promise<ListWorkspacesResponseDto> {
    const limit = Math.min(requestedLimit, MAX_LIMIT);
    const workspaces: ListWorkspacesModel =
      await this.listWorkspacesUseCase.execute(page, limit);

    return ListWorkspacesResponseMapper.toResponse(workspaces, page, limit);
  }

  @Patch(':workspaceId/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a workspace status' })
  @ApiParam({ name: 'workspaceId', format: 'uuid' })
  @ApiOkResponse({ type: CreateWorkspaceResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async updateStatus(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() dto: UpdateWorkspaceStatusRequestDto,
  ): Promise<CreateWorkspaceResponseDto> {
    const model = UpdateWorkspaceStatusRequestMapper.toModel(workspaceId, dto);
    const workspace = await this.updateWorkspaceStatusUseCase.execute(model);

    return CreateWorkspaceResponseMapper.toResponse(workspace);
  }

  @Post(':workspaceId/reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Reset a workspace password' })
  @ApiParam({ name: 'workspaceId', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async resetPassword(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() dto: ResetWorkspacePasswordRequestDto,
  ): Promise<void> {
    const model = ResetWorkspacePasswordRequestMapper.toModel(workspaceId, dto);
    await this.resetWorkspacePasswordUseCase.execute(model);
  }

  @Delete(':workspaceId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a workspace and its projects' })
  @ApiParam({ name: 'workspaceId', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async delete(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
  ): Promise<void> {
    await this.deleteWorkspaceUseCase.execute(workspaceId);
  }
}
