import { resolve } from 'node:path';

import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { getDb, resetDb } from './drizzle.client';

const runMigrations = async (): Promise<void> => {
  try {
    await migrate(getDb(), {
      migrationsFolder: resolve(process.cwd(), 'drizzle'),
    });
  } finally {
    await resetDb();
  }
};

void runMigrations().catch((error: unknown) => {
  console.error('Database migration failed', error);
  process.exitCode = 1;
});
