import { Inject, Injectable } from '@nestjs/common';
import { CHECK_JOB_PORT } from '@shared/tokens/port.tokens';

import type { CheckJobPort } from '../ports/check-job.port';

@Injectable()
export class GetOasCheckUseCase {
  constructor(@Inject(CHECK_JOB_PORT) private readonly jobs: CheckJobPort) {}

  execute(workspaceId: string, jobId: string) {
    return this.jobs.get(workspaceId, jobId);
  }
}
