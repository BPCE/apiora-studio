import type { ImmutableLintInput } from "@apiora/lint-persistence";
import type { OpenApiDiagnostic } from "@apiora/oas-diagnostics";

export const RESOLVER_POLICY_ID = "snapshot-local-v1";

export type LintRequest = ImmutableLintInput;

export interface WorkerLimits {
  maxSnapshotBytes: number;
  maxBundleBytes: number;
  cacheEntries: number;
  maxTasksPerWorker: number;
  maxVersionsPerWorker: number;
}

export interface WorkerTask {
  snapshot: Uint8Array;
  snapshotHash: string;
  bundle: Uint8Array;
  bundleHash: string;
  bundleContentHash: string;
}

export interface LintResult {
  quality: "complete" | "degraded";
  raw: OpenApiDiagnostic[];
  studio: OpenApiDiagnostic[];
  threadId: number;
  engineId: string;
  cacheHit: boolean;
  cacheSize: number;
  recycle: boolean;
}
