import type { RulesetSource } from '@apiora/contracts';

export interface RulesetModel {
  id: string;
  name: string;
  slug: string;
  description: string;
  source: RulesetSource;
  isPlatformDefault: boolean;
  storageKey: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RulesetDetailModel extends RulesetModel {
  content: string;
}
