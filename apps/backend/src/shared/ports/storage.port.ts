export interface StoragePort {
  writeText(key: string, content: string): Promise<void>;
  readText(key: string): Promise<string>;
  delete(key: string): Promise<void>;
  /** Recursively remove a directory prefix (and all nested keys). */
  deletePrefix(prefix: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  /** Publish one complete source tree. Callers use a fresh prefix for replacements. */
  writeDirectory(prefix: string, directory: string): Promise<void>;
  /** Materialize a complete source tree for one operation, cleaning temporary files afterward. */
  withDirectory<T>(
    prefix: string,
    use: (directory: string) => Promise<T>,
  ): Promise<T>;
}
