import type { PromotionLease } from '@modules/ruleset/domain/ports/ruleset-version.port';

export interface RunProjectLintModel {
  workspaceId: string;
  projectId: string;
  promotionLease?: PromotionLease;
}
