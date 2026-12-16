import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    setupFiles: ['./vitest.setup.ts'],
    // Default 5s is below these Spectral runs when CI shares the runner with the rest of the pipeline.
    testTimeout: 30_000,
  },
});
