import { describe, expect, it } from 'vitest';

import { formatGitCloneError } from './git-clone-shallow';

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
