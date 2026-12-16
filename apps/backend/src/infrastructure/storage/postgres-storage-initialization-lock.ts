import { sql } from 'drizzle-orm';

import type { StorageInitializationLockPort } from '@shared/ports/storage-initialization-lock.port';

import { getDb } from '@infrastructure/database/drizzle.client';

export class PostgresStorageInitializationLock implements StorageInitializationLockPort {
  withLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    return getDb().transaction(async (transaction) => {
      await transaction.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`apiora:storage-init:${key}`}, 0))`,
      );
      return work();
    });
  }
}
