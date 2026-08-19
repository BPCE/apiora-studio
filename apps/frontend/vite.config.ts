import { defineConfig } from 'vite';

/**
 * Used by Vitest (`runnerConfig`). `ng serve` prebundling is configured in
 * angular.json `serve.options.prebundle.exclude` — Vite's own optimizeDeps is ignored there.
 */
export default defineConfig({
  optimizeDeps: {
    exclude: [
      '@apiora/studio-spec',
      '@apiora/contracts',
      '@apiora/oas-parser',
      '@apiora/oas-diagnostics',
    ],
  },
});
