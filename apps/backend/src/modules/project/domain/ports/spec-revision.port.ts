import type { ShadowAnalysis } from '@apiora/lint-persistence';

import type { PromotionLease } from '@modules/ruleset/domain/ports/ruleset-version.port';
import type { PersistProjectModel } from '../models/persist-project.model';
import type { PersistProjectLintModel } from '../models/persist-project-lint.model';
import type { ProjectModel } from '../models/project.model';
import type { ProjectSpecMetadata } from '../models/project-spec-metadata.model';
import type { SpecSnapshotReference } from './spec-snapshot.port';

export interface SaveSpecInput {
  workspaceId: string;
  projectId: string;
  saveRequestId: string;
  expectedRevision: bigint;
  content: string;
  rulesetVersionId?: string;
  metadata?: ProjectSpecMetadata;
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
  createWithSnapshot(
    project: PersistProjectModel,
    input: SaveSpecInput,
    reference: SpecSnapshotReference,
  ): Promise<ProjectModel>;
  beginLegacyFile(
    projectId: string,
    rulesetVersionId: string,
  ): Promise<bigint | null>;
  publishLegacy(
    state: PersistProjectLintModel,
    revision: bigint,
    generation: bigint,
    rulesetVersionId?: string,
    promotionLease?: PromotionLease,
    analysis?: ShadowAnalysis & { snapshotHash: string; bundleHash: string },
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
