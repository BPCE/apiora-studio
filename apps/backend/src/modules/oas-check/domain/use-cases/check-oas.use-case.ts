import {
  isOasCheckContentTooLarge,
  OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE,
} from '@apiora/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { CHECK_JOB_PORT } from '@shared/tokens/port.tokens';

import type { CheckOasRequest } from '@apiora/contracts';

import { OasCheckValidationError } from '../errors/oas-check.error';

import type { CheckJobPort } from '../ports/check-job.port';

@Injectable()
export class CheckOasUseCase {
  constructor(@Inject(CHECK_JOB_PORT) private readonly jobs: CheckJobPort) {}

  execute(model: CheckOasRequest, workspaceId: string) {
    if (isOasCheckContentTooLarge(model.content))
      throw new OasCheckValidationError(OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE);

    return this.jobs.create(workspaceId, model);
  }

  get(workspaceId: string, jobId: string) {
    return this.jobs.get(workspaceId, jobId);
  }
}
