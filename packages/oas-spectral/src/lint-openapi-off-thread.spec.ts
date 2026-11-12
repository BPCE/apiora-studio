import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { threadId } from "node:worker_threads";
import { describe, expect, it } from "vitest";

// Use the built public entry: the source wrapper has no adjacent JavaScript worker.
import {
  lintOpenApiContentOffThread,
  lintOpenApiContentResultOffThread,
} from "@apiora/oas-spectral";

const TINY_SPEC = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`;

describe("lintOpenApiContentOffThread", () => {
  it("executes the rule in a different worker thread", async () => {
    const directory = await mkdtemp(join(tmpdir(), "apiora-worker-test-"));
    try {
      const rulesetPath = join(directory, "ruleset.mjs");
      await writeFile(
        rulesetPath,
        `
import { threadId } from 'node:worker_threads';
export default {
  rules: {
    'thread-proof': {
      given: '$',
      then: { function: () => [{ message: String(threadId) }] },
    },
  },
};
`,
      );
      const diagnostics = await lintOpenApiContentOffThread(TINY_SPEC, {
        attachPositions: false,
        rulesetRef: { kind: "file", path: rulesetPath },
      });
      const proof = diagnostics.find(
        (diagnostic) => diagnostic.code === "thread-proof",
      );
      expect(proof).toBeDefined();
      expect(proof?.message).toMatch(/^\d+$/);
      // Also catches a fallback inside Vitest, even when Vitest itself uses a worker.
      expect(Number(proof?.message)).not.toBe(threadId);
      expect(Number(proof?.message)).toBeGreaterThan(0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("retains degraded quality across the legacy worker boundary without changing the array API", async () => {
    const directory = await mkdtemp(join(tmpdir(), "apiora-worker-quality-"));
    try {
      const path = join(directory, "ruleset.mjs");
      await writeFile(
        path,
        `export default {rules:{broken:{given:'$',then:{function:()=>{throw new Error('broken rule');}}}}};`,
      );
      const options = {
        attachPositions: false,
        rulesetRef: { kind: "file" as const, path },
      };
      const result = await lintOpenApiContentResultOffThread(
        TINY_SPEC,
        options,
      );
      expect(result.quality).toBe("degraded");
      expect(await lintOpenApiContentOffThread(TINY_SPEC, options)).toEqual(
        result.diagnostics,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
