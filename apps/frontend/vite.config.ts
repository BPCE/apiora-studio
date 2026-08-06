import { defineConfig } from 'vite';

/**
 * Workspace packages are rebuilt during dev (`pnpm build` / `build:watch`).
 * Excluding them from Vite pre-bundling avoids a stale `.angular/cache/.../vite/deps`
 * snapshot when new exports are added to `@apiora/studio-spec` or siblings.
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
