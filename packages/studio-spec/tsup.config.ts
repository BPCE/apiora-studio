import { defineConfig } from 'tsup';

export default defineConfig((options) => ({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  // Watch rebuilds must not wipe dist/: dependent packages resolve types from here in parallel.
  clean: !options.watch,
  treeshake: true,
  external: ['@apiora/oas-diagnostics', '@apiora/oas-parser', 'js-yaml', 'yaml'],
}));
