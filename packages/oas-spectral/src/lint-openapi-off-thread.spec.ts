import { describe, expect, it } from 'vitest';

import { lintOpenApiContentOffThread } from './lint-openapi-off-thread';

const TINY_SPEC = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`;

describe('lintOpenApiContentOffThread', () => {
  it('returns diagnostics without blocking the event loop', async () => {
    let ticks = 0;
    const probe = setInterval(() => {
      ticks += 1;
    }, 20);

    try {
      const diagnostics = await lintOpenApiContentOffThread(TINY_SPEC, {
        attachPositions: false,
        rulesetRef: { kind: 'builtin', id: 'oas-default' },
      });
      expect(Array.isArray(diagnostics)).toBe(true);
      expect(ticks).toBeGreaterThan(0);
    } finally {
      clearInterval(probe);
    }
  });
});
