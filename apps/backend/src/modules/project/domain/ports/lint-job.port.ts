import type { ProjectLintDiagnosticModel } from '../models/project-lint-diagnostic.model';

export interface LintRequest {
  projectId: string;
  requestId: string;
  specRevision: bigint;
  rulesetVersionId: string;
  engineId: string;
  policyId: string;
  maxAttempts?: number;
}

export interface LintJobModel extends Omit<LintRequest, 'maxAttempts'> {
  id: string;
  generation: bigint;
  attemptCount: number;
  maxAttempts: number;
}

export interface ClaimedLintJob extends LintJobModel {
  leaseToken: string;
  leaseExpiresAt: Date;
}

/** Persistence only. Callers authorize the project and execute lint outside transactions. */
export interface LintJobPort {
  request(input: LintRequest): Promise<LintJobModel>;
  claim(
    owner: string,
    engineId: string,
    leaseMs: number,
  ): Promise<ClaimedLintJob | null>;
  renew(jobId: string, leaseToken: string, leaseMs: number): Promise<boolean>;
  recoverExpired(limit?: number): Promise<number>;
  publish(
    jobId: string,
    leaseToken: string,
    diagnostics: ProjectLintDiagnosticModel[],
  ): Promise<boolean>;
}
