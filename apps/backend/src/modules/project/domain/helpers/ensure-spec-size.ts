import {
  isOpenApiStudioContentTooLarge,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
} from '@apiora/contracts';

import { ProjectValidationError } from '../errors/project.error';

export function ensureSpecSize(content: string): void {
  if (isOpenApiStudioContentTooLarge(content)) {
    throw new ProjectValidationError(OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE);
  }
}
