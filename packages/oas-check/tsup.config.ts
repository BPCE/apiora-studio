import { defineConfig } from 'tsup';

export default defineConfig((options) => ({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: !options.watch,
  treeshake: true,
  external: ['@apiora/oas-diagnostics', '@apiora/oas-parser'],
}));
