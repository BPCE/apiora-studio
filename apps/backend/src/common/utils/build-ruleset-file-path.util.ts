import { resolve } from 'node:path';

export const buildRulesetFilePath = (
  storageRoot: string,
  storageKey: string,
): string => resolve(storageRoot, storageKey);
