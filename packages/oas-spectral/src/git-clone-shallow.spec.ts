import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { formatGitCloneError, gitCloneShallow } from './git-clone-shallow';

const authenticatedUrl =
  'https://x-token-auth:read-token@git.example.com/org/rules.git';
const cleanUrl = 'https://git.example.com/org/rules.git';

describe('formatGitCloneError', () => {
  it('redacts credentials from timeout errors', () => {
    expect(
      formatGitCloneError({ killed: true }, authenticatedUrl, 'main'),
    ).toBe(`git clone timed out after 120s (${cleanUrl} @ main)`);
  });

  it('redacts credentials echoed in branch errors', () => {
    expect(
      formatGitCloneError(
        {
          stderr: `fatal: Remote branch missing not found in upstream origin\n${authenticatedUrl}`,
        },
        authenticatedUrl,
        'missing',
      ),
    ).toBe(
      `fatal: Remote branch missing not found in upstream origin (repo: ${cleanUrl})`,
    );
  });

  it('redacts credentials from generic stderr and Error messages', () => {
    expect(
      formatGitCloneError(
        { stderr: `fatal: unable to access ${authenticatedUrl}` },
        authenticatedUrl,
        'main',
      ),
    ).toBe(`fatal: unable to access ${cleanUrl}`);

    expect(
      formatGitCloneError(
        new Error(`clone failed for ${authenticatedUrl}`),
        authenticatedUrl,
        'main',
      ),
    ).toBe(`clone failed for ${cleanUrl}`);
  });

  it('returns an actionable authentication error without credentials', () => {
    expect(
      formatGitCloneError(
        {
          stderr: `fatal: Authentication failed for '${authenticatedUrl}'`,
        },
        authenticatedUrl,
        'main',
      ),
    ).toBe(
      `Git authentication failed for ${cleanUrl}. Check the repository URL and read token.`,
    );
  });
});

const git = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async () => {
  const { promisify } = await import('node:util');
  return {
    execFile: Object.assign(() => undefined, { [promisify.custom]: git }),
  };
});

describe('gitCloneShallow pinned commit', () => {
  it('fetches a SHA and verifies the detached checkout without using --branch', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'apiora-git-sha-'));
    const sha = 'a'.repeat(40);
    git.mockReset().mockResolvedValue({ stdout: '' });
    git
      .mockResolvedValueOnce({ stdout: '' })
      .mockResolvedValueOnce({ stdout: '' })
      .mockResolvedValueOnce({ stdout: '' })
      .mockResolvedValueOnce({ stdout: `${sha}\n` });
    try {
      expect(
        await gitCloneShallow('https://example.test/rules.git', sha, directory),
      ).toBe(sha);
      expect(git.mock.calls.map((call) => call[1])).toEqual([
        ['init', directory],
        [
          '-C',
          directory,
          'fetch',
          '--depth',
          '1',
          'https://example.test/rules.git',
          sha,
        ],
        ['-C', directory, 'checkout', '--detach', 'FETCH_HEAD'],
        ['-C', directory, 'rev-parse', 'HEAD'],
      ]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rejects a checkout that does not match the requested SHA', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'apiora-git-mismatch-'));
    git.mockReset().mockResolvedValue({ stdout: 'b'.repeat(40) });
    try {
      await expect(
        gitCloneShallow(
          'https://example.test/rules.git',
          'a'.repeat(40),
          directory,
        ),
      ).rejects.toThrow('does not match the requested commit');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
