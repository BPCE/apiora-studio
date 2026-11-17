import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';

import type { Response } from 'express';

import {
  LintPublicationChangedError,
  ProjectNotFoundError,
  ProjectSlugAlreadyExistsError,
  ProjectSpecNotFoundError,
  ProjectValidationError,
} from '@modules/project/domain/errors/project.error';
import {
  SpecRevisionConflictError,
  SpecRulesetVersionError,
  SpecSaveIdentityConflictError,
  SpecSavePreconditionRequiredError,
} from '@modules/project/domain/ports/spec-revision.port';

@Catch(
  LintPublicationChangedError,
  SpecRevisionConflictError,
  SpecSaveIdentityConflictError,
  SpecSavePreconditionRequiredError,
  SpecRulesetVersionError,
  ProjectSlugAlreadyExistsError,
  LintPublicationChangedError,
  ProjectNotFoundError,
  ProjectSpecNotFoundError,
  ProjectValidationError,
)
export class ProjectExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof LintPublicationChangedError) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        code: 'LINT_PUBLICATION_CHANGED',
        message: exception.message,
      });
      return;
    }

    if (
      exception instanceof SpecRevisionConflictError ||
      exception instanceof SpecSaveIdentityConflictError ||
      exception instanceof SpecSavePreconditionRequiredError ||
      exception instanceof SpecRulesetVersionError
    ) {
      const status =
        exception instanceof SpecRevisionConflictError
          ? 412
          : exception instanceof SpecSavePreconditionRequiredError
            ? 428
            : 409;
      response.status(status).json({
        statusCode: status,
        code:
          exception instanceof SpecRulesetVersionError
            ? 'RULESET_VERSION_UNAVAILABLE'
            : exception instanceof SpecSaveIdentityConflictError
              ? 'SPEC_SAVE_IDENTITY_CONFLICT'
              : exception instanceof SpecRevisionConflictError
                ? 'SPEC_REVISION_CONFLICT'
                : 'SPEC_SAVE_PRECONDITION_REQUIRED',
        message: exception.message,
      });
      return;
    }

    if (exception instanceof ProjectSlugAlreadyExistsError) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        code: 'PROJECT_IDENTITY_CONFLICT',
        message: exception.message,
      });
      return;
    }

    if (
      exception instanceof ProjectNotFoundError ||
      exception instanceof ProjectSpecNotFoundError
    ) {
      response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof ProjectValidationError) {
      response.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        message: exception.message,
      });
      return;
    }

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    });
  }
}
