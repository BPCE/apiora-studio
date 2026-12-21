import type { ImmutableObjectReference } from '@shared/ports/immutable-object-reference';

export interface RulesetVersion {
  id: string;
  rulesetId: string;
  bundleHash: string;
  reference: ImmutableObjectReference;
  commitSha: string | null;
}

export interface RulesetBundlePort {
  put(bytes: Uint8Array, bundleHash: string): Promise<ImmutableObjectReference>;
  read(
    version: Pick<RulesetVersion, 'bundleHash' | 'reference'>,
  ): Promise<Uint8Array>;
}

export interface RulesetPromotion {
  id: string;
  rulesetId: string;
  versionId: string;
  includeImplicit: boolean;
  cursor: string | null;
  targetProjectId: string | null;
  leaseToken: string;
}

export type PromotionLease = Pick<RulesetPromotion, 'id' | 'leaseToken'>;

export interface RelintProject {
  id: string;
  workspaceId: string;
  specRevision: bigint;
}

export type LegacyReadFailure = 'missing' | 'unavailable';

export interface RulesetVersionPort {
  register(input: Omit<RulesetVersion, 'id'>): Promise<RulesetVersion>;
  find(id: string): Promise<RulesetVersion | null>;
  list(rulesetId: string): Promise<RulesetVersion[]>;
  activeForRuleset(rulesetId: string): Promise<RulesetVersion | null>;
  activateInitial(rulesetId: string, versionId: string): Promise<void>;
  activeForProject(projectId: string): Promise<RulesetVersion | null>;
  promote(
    rulesetId: string,
    versionId: string,
    makeDefault?: boolean,
  ): Promise<string>;
  claimPromotion(leaseMs?: number): Promise<RulesetPromotion | null>;
  renewPromotion(
    promotion: RulesetPromotion,
    leaseMs?: number,
  ): Promise<boolean>;
  projects(
    promotion: RulesetPromotion,
    limit: number,
  ): Promise<RelintProject[]>;
  pendingLegacy(limit?: number): Promise<RelintProject[]>;
  enqueueBatch(
    promotion: RulesetPromotion,
    projects: RelintProject[],
    deferred?: string[],
    readFailures?: ReadonlyMap<string, LegacyReadFailure>,
  ): Promise<boolean>;
}
