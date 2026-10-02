export interface StoragePort {
  writeText(key: string, content: string): Promise<void>;
  readText(key: string): Promise<string>;
  delete(key: string): Promise<void>;
  /** Recursively remove a directory prefix (and all nested keys). */
  deletePrefix(prefix: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
