import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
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
  getSchemaPath,
} from '@nestjs/swagger';

import type { Response } from 'express';

import { API_VERSION } from '@common/consts/api.const';
import {
  DEFAULT_LIMIT,
  DEFAULT_PAGE,
  MAX_LIMIT,
} from '@common/consts/pagination.const';
import { ErrorResponseDto } from '@common/dtos/error-response.dto';
import { ParsePositiveIntWithDefaultPipe } from '@common/pipes/parse-positive-int-with-default.pipe';
import { Workspace, WorkspaceId } from '@infrastructure/security/decorators';
import { CreateProjectRequestDto } from '@modules/project/api/dtos/requests/create-project-request.dto';
import { ImportProjectRequestDto } from '@modules/project/api/dtos/requests/import-project-request.dto';
import { ProjectLintDiagnosticsQueryDto } from '@modules/project/api/dtos/requests/project-lint-diagnostics-query.dto';
import { PutProjectSpecRequestDto } from '@modules/project/api/dtos/requests/put-project-spec-request.dto';
import { UpdateProjectRequestDto } from '@modules/project/api/dtos/requests/update-project-request.dto';
import { ListProjectsResponseDto } from '@modules/project/api/dtos/responses/list-projects-response.dto';
import { ProjectLintDiagnosticsResponseDto } from '@modules/project/api/dtos/responses/project-lint-diagnostics-response.dto';
import { ProjectLintResponseDto } from '@modules/project/api/dtos/responses/project-lint-response.dto';
import { ProjectResponseDto } from '@modules/project/api/dtos/responses/project-response.dto';
import { ProjectSpecResponseDto } from '@modules/project/api/dtos/responses/project-spec-response.dto';
import { ProjectExceptionFilter } from '@modules/project/api/filters/project-exception.filter';
import { CreateProjectRequestMapper } from '@modules/project/api/mappers/requests/create-project-request.mapper';
import { ImportProjectRequestMapper } from '@modules/project/api/mappers/requests/import-project-request.mapper';
import { PutProjectSpecRequestMapper } from '@modules/project/api/mappers/requests/put-project-spec-request.mapper';
import { UpdateProjectRequestMapper } from '@modules/project/api/mappers/requests/update-project-request.mapper';
import { ListProjectsResponseMapper } from '@modules/project/api/mappers/responses/list-projects-response.mapper';
import { ProjectResponseMapper } from '@modules/project/api/mappers/responses/project-response.mapper';
import { ProjectSpecResponseMapper } from '@modules/project/api/mappers/responses/project-spec-response.mapper';
import { prefersRawYaml } from '@modules/project/api/utils/prefers-raw-yaml.util';
import { parseSpecRevisionEtag } from '@modules/project/domain/helpers/spec-revision-etag';
import { CreateProjectUseCase } from '@modules/project/domain/use-cases/create-project.use-case';
import { DeleteProjectUseCase } from '@modules/project/domain/use-cases/delete-project.use-case';
import { GetProjectUseCase } from '@modules/project/domain/use-cases/get-project.use-case';
import { GetProjectLintUseCase } from '@modules/project/domain/use-cases/get-project-lint.use-case';
import { GetProjectLintDiagnosticsUseCase } from '@modules/project/domain/use-cases/get-project-lint-diagnostics.use-case';
import { GetProjectSpecUseCase } from '@modules/project/domain/use-cases/get-project-spec.use-case';
import { ImportProjectUseCase } from '@modules/project/domain/use-cases/import-project.use-case';
import { ListProjectsUseCase } from '@modules/project/domain/use-cases/list-projects.use-case';
import { SaveProjectSpecUseCase } from '@modules/project/domain/use-cases/save-project-spec.use-case';
import { UpdateProjectUseCase } from '@modules/project/domain/use-cases/update-project.use-case';

import type { ListProjectsModel } from '@modules/project/domain/models/list-projects.model';
import type { ProjectModel } from '@modules/project/domain/models/project.model';
import type { ProjectSpecFormat } from '@modules/project/domain/models/project-spec.model';
import type { ProjectSpecModel } from '@modules/project/domain/models/project-spec.model';

@Controller({ path: 'projects', version: API_VERSION })
@ApiTags('Projects')
@ApiBearerAuth()
@Workspace()
@UseFilters(ProjectExceptionFilter)
export class ProjectController {
  constructor(
    private readonly createProjectUseCase: CreateProjectUseCase,
    private readonly importProjectUseCase: ImportProjectUseCase,
    private readonly listProjectsUseCase: ListProjectsUseCase,
    private readonly getProjectUseCase: GetProjectUseCase,
    private readonly getProjectSpecUseCase: GetProjectSpecUseCase,
    private readonly getProjectLintUseCase: GetProjectLintUseCase,
    private readonly getProjectLintDiagnosticsUseCase: GetProjectLintDiagnosticsUseCase,
    private readonly saveProjectSpecUseCase: SaveProjectSpecUseCase,
    private readonly updateProjectUseCase: UpdateProjectUseCase,
    private readonly deleteProjectUseCase: DeleteProjectUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a project with an initial OpenAPI spec file',
  })
  @ApiCreatedResponse({ type: ProjectResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async create(
    @WorkspaceId() workspaceId: string,
    @Body() dto: CreateProjectRequestDto,
  ): Promise<ProjectResponseDto> {
    const model = CreateProjectRequestMapper.toModel(workspaceId, dto);
    const project: ProjectModel =
      await this.createProjectUseCase.execute(model);

    return ProjectResponseMapper.toResponse(project);
  }

  @Post('import')
  @ApiOperation({
    summary: 'Import an OpenAPI document (create project or replace spec)',
    description:
      'Accepts YAML or JSON OpenAPI text. Omit `projectId` to create a project; set it to replace an existing project spec in the same workspace.',
  })
  @ApiCreatedResponse({ type: ProjectResponseDto })
  @ApiOkResponse({ type: ProjectResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async importProject(
    @WorkspaceId() workspaceId: string,
    @Body() dto: ImportProjectRequestDto,
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProjectResponseDto> {
    const model = ImportProjectRequestMapper.toModel(workspaceId, dto);

    if (model.projectId)
      model.expectedRevision = parseSpecRevisionEtag(model.projectId, ifMatch);

    const result = await this.importProjectUseCase.execute(model);
    response.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return ProjectResponseMapper.toResponse(result.project);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List projects' })
  @ApiQuery({ name: 'page', required: false, example: DEFAULT_PAGE })
  @ApiQuery({ name: 'limit', required: false, example: DEFAULT_LIMIT })
  @ApiOkResponse({ type: ListProjectsResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async list(
    @WorkspaceId() workspaceId: string,
    @Query('page', new ParsePositiveIntWithDefaultPipe(DEFAULT_PAGE))
    page: number = DEFAULT_PAGE,
    @Query('limit', new ParsePositiveIntWithDefaultPipe(DEFAULT_LIMIT))
    requestedLimit: number = DEFAULT_LIMIT,
  ): Promise<ListProjectsResponseDto> {
    const limit = Math.min(requestedLimit, MAX_LIMIT);
    const projects: ListProjectsModel = await this.listProjectsUseCase.execute(
      workspaceId,
      page,
      limit,
    );

    return ListProjectsResponseMapper.toResponse(projects, page, limit);
  }

  @Get(':projectId/spec')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get project OpenAPI spec (yaml or json)',
    description:
      'JSON `{ format, content }` by default. Send `Accept: text/yaml` for a raw YAML body. `format=json` always returns the JSON envelope.',
  })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiQuery({
    name: 'format',
    required: false,
    enum: ['yaml', 'json'],
    example: 'yaml',
  })
  @ApiOkResponse({
    content: {
      'application/json': {
        schema: { $ref: getSchemaPath(ProjectSpecResponseDto) },
      },
      'text/yaml': {
        schema: { type: 'string' },
      },
    },
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async getSpec(
    @WorkspaceId() workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Headers('accept') accept: string | undefined,
    @Query('format') format: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    const resolvedFormat: ProjectSpecFormat =
      format === 'json' ? 'json' : 'yaml';
    const spec: ProjectSpecModel = await this.getProjectSpecUseCase.execute(
      workspaceId,
      projectId,
      resolvedFormat,
    );

    if (spec.etag) response.setHeader('ETag', spec.etag);

    if (resolvedFormat === 'yaml' && prefersRawYaml(accept)) {
      response.setHeader('Content-Type', 'text/yaml; charset=utf-8');
      response.setHeader('Vary', 'Accept');
      response.status(HttpStatus.OK).send(spec.content);
      return;
    }

    response
      .status(HttpStatus.OK)
      .json(ProjectSpecResponseMapper.toResponse(spec));
  }

  @Get(':projectId/lint')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get cached Spectral lint results for a project' })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiOkResponse({ type: ProjectLintResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async getLint(
    @WorkspaceId() workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Headers('if-none-match') etag: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProjectLintResponseDto | undefined> {
    const result = await this.getProjectLintUseCase.execute(
      workspaceId,
      projectId,
      etag,
    );
    response.setHeader('ETag', result.etag);
    response.setHeader('Cache-Control', 'private, no-cache');
    response.vary('Authorization');
    if (result.notModified) {
      response.status(HttpStatus.NOT_MODIFIED);
      return;
    }
    return result.body;
  }

  @Get(':projectId/lint/diagnostics')
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Read a bounded page from the current complete lint publication',
  })
  @ApiOkResponse({ type: ProjectLintDiagnosticsResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getLintDiagnostics(
    @WorkspaceId() workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: ProjectLintDiagnosticsQueryDto,
  ): Promise<ProjectLintDiagnosticsResponseDto> {
    return await this.getProjectLintDiagnosticsUseCase.execute(
      workspaceId,
      projectId,
      query,
    );
  }

  @Put(':projectId/spec')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Replace project OpenAPI spec file (YAML)',
  })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiOkResponse({ type: ProjectSpecResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async putSpec(
    @WorkspaceId() workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: PutProjectSpecRequestDto,
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProjectSpecResponseDto> {
    const model = PutProjectSpecRequestMapper.toModel(
      workspaceId,
      projectId,
      dto,
    );
    model.expectedRevision = parseSpecRevisionEtag(projectId, ifMatch);
    const spec: ProjectSpecModel =
      await this.saveProjectSpecUseCase.execute(model);

    if (spec.etag) response.setHeader('ETag', spec.etag);

    return ProjectSpecResponseMapper.toResponse(spec);
  }

  @Get(':projectId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get project metadata' })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiOkResponse({ type: ProjectResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async get(
    @WorkspaceId() workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<ProjectResponseDto> {
    const project: ProjectModel = await this.getProjectUseCase.execute(
      workspaceId,
      projectId,
    );

    return ProjectResponseMapper.toResponse(project);
  }

  @Patch(':projectId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update project metadata (title, currentStep)',
  })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiOkResponse({ type: ProjectResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async update(
    @WorkspaceId() workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: UpdateProjectRequestDto,
  ): Promise<ProjectResponseDto> {
    const model = UpdateProjectRequestMapper.toModel(
      workspaceId,
      projectId,
      dto,
    );
    const project: ProjectModel =
      await this.updateProjectUseCase.execute(model);

    return ProjectResponseMapper.toResponse(project);
  }

  @Delete(':projectId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a project and its spec file' })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async delete(
    @WorkspaceId() workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<void> {
    await this.deleteProjectUseCase.execute(workspaceId, projectId);
  }
}
