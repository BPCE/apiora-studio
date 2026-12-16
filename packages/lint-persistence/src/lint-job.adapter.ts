import type { OpenApiDiagnostic as ProjectLintDiagnosticModel } from '@apiora/oas-diagnostics';

import {
  claimLintJob,
  recoverExpiredLintJobs,
  renewLintLease,
} from './claim-lint-job';
import { compareShadowLints } from './compare-shadow-lints';
import { loadLintInputs } from './lint-job-inputs';
import { publishLintJob } from './publish-lint-job';
import { requestLintInTransaction } from './request-lint';
import { enqueueShadowLints, requestShadowLint } from './shadow-lint-job';
import {
  failPrimaryLint,
  failShadowLint,
  finishPrimaryLint,
  finishShadowLint,
} from './settle-lint-attempt';

import type {
  ClaimedLintJob,
  JobCompatibility,
  LintJobPort,
  LintRequest,
  ShadowAnalysis,
} from './contracts';
import type { LintDatabase } from './lint-job-db';

/** No Nest dependency or global connection. The application owns the injected database/pool. */
export class LintJobAdapter implements LintJobPort {
  constructor(private readonly db: LintDatabase) {}

  request(input: LintRequest) {
    return this.db.transaction((tx) => requestLintInTransaction(tx, input));
  }

  claim(
    owner: string,
    engineId: string,
    leaseMs: number,
    options: JobCompatibility = {},
  ) {
    return claimLintJob(this.db, owner, engineId, leaseMs, options);
  }

  renew(jobId: string, leaseToken: string, leaseMs: number) {
    return renewLintLease(this.db, jobId, leaseToken, leaseMs);
  }

  recoverExpired(
    limit = 100,
    options: JobCompatibility & { engineId?: string; backoffMs?: number } = {},
  ) {
    return recoverExpiredLintJobs(this.db, limit, options);
  }

  publish(
    jobId: string,
    leaseToken: string,
    diagnostics: ProjectLintDiagnosticModel[],
  ) {
    return publishLintJob(this.db, jobId, leaseToken, diagnostics);
  }

  requestShadow(
    primaryJobId: string,
    engineId: string,
    policyId?: string,
    protocolVersion?: number,
  ) {
    return requestShadowLint(
      this.db,
      primaryJobId,
      engineId,
      policyId,
      protocolVersion,
    );
  }

  enqueueShadows(
    engineId: string,
    limit?: number,
    projectIds?: readonly string[],
  ) {
    return enqueueShadowLints(this.db, engineId, limit, projectIds);
  }

  /** Read only: compare linked executions, never the latest project display. */
  compareShadows(
    engineId: string,
    projectIds: readonly string[],
    limit?: number,
  ) {
    return compareShadowLints(this.db, engineId, projectIds, limit);
  }

  inputs(job: ClaimedLintJob) {
    return loadLintInputs(this.db, job);
  }

  finishShadow(
    job: ClaimedLintJob,
    analysis: ShadowAnalysis,
    beforeFinalize?: () => Promise<void>,
  ) {
    return finishShadowLint(this.db, job, analysis, beforeFinalize);
  }

  failShadow(job: ClaimedLintJob, code: string, retryMs: number | null) {
    return failShadowLint(this.db, job, code, retryMs);
  }

  finishPrimary(
    job: ClaimedLintJob,
    analysis: ShadowAnalysis,
    beforeFinalize?: () => Promise<void>,
  ) {
    return finishPrimaryLint(this.db, job, analysis, beforeFinalize);
  }

  failPrimary(job: ClaimedLintJob, code: string, retryMs: number | null) {
    return failPrimaryLint(this.db, job, code, retryMs);
  }
}

export { requestLintInTransaction } from './request-lint';
