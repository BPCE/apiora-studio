import { defineConfig } from 'tsup';

export default defineConfig((options) => ({
  entry: {
    index: 'src/index.ts',
    'lint-openapi-worker': 'src/lint-openapi-worker.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  // Watch rebuilds must not wipe dist/: dependent packages resolve types from here in parallel.
  clean: !options.watch,
  treeshake: true,
  external: [
    '@apiora/oas-diagnostics',
    '@stoplight/spectral-core',
    '@stoplight/spectral-ruleset-bundler',
    '@stoplight/spectral-ruleset-bundler/with-loader',
    '@stoplight/spectral-runtime',
    '@stoplight/spectral-rulesets',
    'yaml',
  ],
}));
