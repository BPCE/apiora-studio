import type { ImmutableObjectReference } from "@apiora/lint-storage";
import type { OpenApiDiagnostic as ProjectLintDiagnosticModel } from "@apiora/oas-diagnostics";

export interface LintRequest {
  projectId: string;
  requestId: string;
  specRevision: bigint;
  rulesetVersionId: string;
  engineId: string;
  policyId: string;
  maxAttempts?: number;
  protocolVersion?: number;
}

export interface LintJobModel extends Omit<LintRequest, "maxAttempts"> {
  id: string;
  generation: bigint;
  attemptCount: number;
  maxAttempts: number;
}

export interface ClaimedLintJob extends Omit<
  LintJobModel,
  "projectId" | "specRevision" | "generation"
> {
  projectId: string | null;
  specRevision: bigint | null;
  generation: bigint | null;
  leaseToken: string;
  leaseExpiresAt: Date;
  publicationMode: "primary" | "shadow";
  protocolVersion: number;
  shadowOfJobId: string | null;
}

/** Persistence only. Callers authorize the project and execute lint outside transactions. */
export interface LintJobPort {
  request(input: LintRequest): Promise<LintJobModel>;
  claim(
    owner: string,
    engineId: string,
    leaseMs: number,
    compatibility?: JobCompatibility,
  ): Promise<ClaimedLintJob | null>;
  renew(jobId: string, leaseToken: string, leaseMs: number): Promise<boolean>;
  recoverExpired(
    limit?: number,
    compatibility?: JobCompatibility & {
      engineId?: string;
      backoffMs?: number;
    },
  ): Promise<number>;
  publish(
    jobId: string,
    leaseToken: string,
    diagnostics: ProjectLintDiagnosticModel[],
  ): Promise<boolean>;
}

export const LINT_PROTOCOL_VERSION = 1;
export const STUDIO_POLICY_ID = "studio-v1";
export const SHADOW_ENGINE_ID_PATTERN = /^spectral-piscina-v1:[a-f0-9]{64}$/;

export interface JobCompatibility {
  publicationMode?: "primary" | "shadow";
  protocolVersion?: number;
  policyId?: string;
}

export interface ShadowAnalysis {
  quality: "complete" | "degraded";
  raw: ProjectLintDiagnosticModel[];
  studio: ProjectLintDiagnosticModel[];
}

export interface ImmutableLintInput {
  snapshot: ImmutableObjectReference;
  bundle: ImmutableObjectReference;
  bundleHash: string;
}

/** Only the operations required by a shadow consumer; same adapter and durable jobs. */
export interface ShadowJobPort extends Pick<
  LintJobPort,
  "claim" | "renew" | "recoverExpired"
> {
  inputs(job: ClaimedLintJob): Promise<ImmutableLintInput | null>;
  finishShadow(
    job: ClaimedLintJob,
    analysis: ShadowAnalysis,
    beforeFinalize?: () => Promise<void>,
  ): Promise<boolean>;
  failShadow(
    job: ClaimedLintJob,
    code: string,
    retryMs: number | null,
  ): Promise<boolean>;
}

/** Same durable queue and fencing; only primary complete results may publish. */
export interface PrimaryJobPort extends ShadowJobPort {
  finishPrimary(
    job: ClaimedLintJob,
    analysis: ShadowAnalysis,
    beforeFinalize?: () => Promise<void>,
  ): Promise<boolean>;
  failPrimary(
    job: ClaimedLintJob,
    code: string,
    retryMs: number | null,
  ): Promise<boolean>;
}
