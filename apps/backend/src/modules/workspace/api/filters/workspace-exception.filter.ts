import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';

import type { Response } from 'express';

import {
  WorkspaceNameAlreadyExistsError,
  WorkspaceNotFoundError,
  WorkspaceSlugAlreadyExistsError,
  WorkspaceValidationError,
} from '@modules/workspace/domain/errors/workspace.error';

@Catch(
  WorkspaceSlugAlreadyExistsError,
  WorkspaceNameAlreadyExistsError,
  WorkspaceValidationError,
  WorkspaceNotFoundError,
)
export class WorkspaceExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    if (
      exception instanceof WorkspaceSlugAlreadyExistsError ||
      exception instanceof WorkspaceNameAlreadyExistsError
    ) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof WorkspaceValidationError) {
      response.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof WorkspaceNotFoundError) {
      response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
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
