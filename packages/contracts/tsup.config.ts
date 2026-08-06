import { defineConfig } from 'tsup';

export default defineConfig((options) => ({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  // Watch rebuilds must not wipe dist/: apps resolve types from here while other watches run.
  clean: !options.watch,
  treeshake: true,
  external: ['zod'],
}));
