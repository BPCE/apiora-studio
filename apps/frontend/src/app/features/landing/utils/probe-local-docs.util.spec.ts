import { afterEach, describe, expect, it, vi } from 'vitest';

import { probeLocalDocs, redirectToDocs } from './probe-local-docs.util';

describe('probeLocalDocs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns true when fetch resolves', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 200 })),
    );

    await expect(probeLocalDocs('http://localhost:3001')).resolves.toBe(true);
  });

  it('returns false when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(probeLocalDocs('http://localhost:3001')).resolves.toBe(false);
  });
});

describe('redirectToDocs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('replaces the current location', () => {
    const replace = vi.fn();
    vi.stubGlobal('location', { replace });

    redirectToDocs('http://localhost:3001');

    expect(replace).toHaveBeenCalledWith('http://localhost:3001');
  });
});
