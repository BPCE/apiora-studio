/** Coordinates source bootstrap across API replicas; unrelated to lint job execution. */
export interface StorageInitializationLockPort {
  withLock<T>(key: string, work: () => Promise<T>): Promise<T>;
}
