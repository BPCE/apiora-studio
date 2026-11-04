import type { PersistProjectLintModel } from '../models/persist-project-lint.model';
import type { SpecSnapshotReference } from './spec-snapshot.port';

export interface SaveSpecInput {
  workspaceId: string;
  projectId: string;
  saveRequestId: string;
  expectedRevision: bigint;
  content: string;
  rulesetVersionId: string;
}
export interface SaveSpecAck {
  revision: bigint;
  generation: bigint;
  jobId: string;
}
export interface CurrentSpecRevision {
  revision: bigint;
  generation: bigint;
  reference: SpecSnapshotReference;
}
export interface SpecRevisionPort {
  publishLegacy(
    state: PersistProjectLintModel,
    revision: bigint,
    generation: bigint,
  ): Promise<boolean>;
  replay(input: SaveSpecInput): Promise<SaveSpecAck | null>;
  save(
    input: SaveSpecInput,
    reference: SpecSnapshotReference,
  ): Promise<SaveSpecAck>;
  current(
    workspaceId: string,
    projectId: string,
  ): Promise<CurrentSpecRevision | null>;
}
export class SpecRevisionConflictError extends Error {}
export class SpecSaveIdentityConflictError extends Error {}
export class SpecSavePreconditionRequiredError extends Error {}
export class SpecRulesetVersionError extends Error {}
