import { defineConfig } from 'tsup';

export default defineConfig((options) => ({
  entry: ['src/index.ts', 'src/schema.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  // Watch rebuilds must not wipe dist/: dependent packages resolve types from here in parallel.
  clean: !options.watch,
  treeshake: true,
  external: [
    'drizzle-orm',
    'drizzle-orm/pg-core',
    'drizzle-orm/node-postgres',
    'pg',
    '@apiora/oas-diagnostics',
    '@apiora/lint-storage',
  ],
}));
