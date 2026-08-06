import { drizzle } from 'drizzle-orm/node-postgres';
import * as pg from 'pg';

import * as schema from '@infrastructure/database/schema';

import { loadBackendEnv } from '../../../load-env';

loadBackendEnv();

type AppDb = ReturnType<typeof drizzle<typeof schema>>;
type PgPool = InstanceType<typeof pg.Pool>;

let dbInstance: AppDb | null = null;
let poolInstance: PgPool | null = null;

export const getDb = (): AppDb => {
  if (dbInstance) {
    return dbInstance;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }

  const pool = new pg.Pool({
    connectionString: databaseUrl,
  });
  poolInstance = pool;

  dbInstance = drizzle(pool, { schema });
  return dbInstance;
};

export const resetDb = async (): Promise<void> => {
  if (poolInstance) {
    await poolInstance.end();
  }

  poolInstance = null;
  dbInstance = null;
};
