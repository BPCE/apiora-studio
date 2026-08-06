import { RulesetCacheNotReadyError } from './errors';

let overlayPath: string | null = null;

export const setDefaultRulesetOverlayPath = (path: string): void => {
  overlayPath = path;
};

export const getDefaultRulesetOverlayPath = (): string => {
  if (!overlayPath) {
    throw new RulesetCacheNotReadyError();
  }

  return overlayPath;
};

export const resetDefaultRulesetOverlayPathForTests = (): void => {
  overlayPath = null;
};
