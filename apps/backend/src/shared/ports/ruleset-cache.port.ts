/** Ensures the platform default Spectral ruleset cache is available on disk. */
export interface RulesetCachePort {
  ensureReady(): Promise<void>;
  /** Release ephemeral bootstrap files after the catalogue has consumed them. */
  release?(): Promise<void>;
  /** Absolute path to the cached overlay YAML when the cache has been synced. */
  getOverlayPath(): string | undefined;
}
