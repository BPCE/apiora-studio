import { describe, expect, it } from 'vitest';

import {
  buildAuthenticatedGitCloneUrl,
  DEFAULT_BITBUCKET_GIT_USERNAME,
  redactGitCredentialsFromText,
  resolveGitCloneUrl,
  stripGitCredentialsFromUrl,
} from './git-auth';

describe('stripGitCredentialsFromUrl', () => {
  it('returns clean HTTPS URLs unchanged', () => {
    expect(
      stripGitCredentialsFromUrl(
        'https://git.example.com/scm/project/rulesets.git',
      ),
    ).toBe('https://git.example.com/scm/project/rulesets.git');
  });

  it('strips userinfo from authenticated URLs', () => {
    expect(
      stripGitCredentialsFromUrl(
        'https://x-token-auth:read-token-secret@git.example.com/scm/project/rulesets.git',
      ),
    ).toBe('https://git.example.com/scm/project/rulesets.git');
  });
});

describe('redactGitCredentialsFromText', () => {
  it('redacts plain and percent-encoded credentials from Git output', () => {
    expect(
      redactGitCredentialsFromText(
        "fatal: unable to access 'https://x-token-auth:read%2Ftoken@git.example.com/repo.git/'",
      ),
    ).toBe("fatal: unable to access 'https://git.example.com/repo.git/'");
  });

  it('leaves clean URLs and unrelated text unchanged', () => {
    expect(
      redactGitCredentialsFromText(
        'fatal: repository https://git.example.com/repo.git was not found',
      ),
    ).toBe('fatal: repository https://git.example.com/repo.git was not found');
  });
});

describe('buildAuthenticatedGitCloneUrl', () => {
  it('rebuilds Bitbucket-style authenticated clone URLs', () => {
    expect(
      buildAuthenticatedGitCloneUrl(
        'https://git.example.com/scm/project/rulesets.git',
        'read-token-secret',
      ),
    ).toBe(
      `https://${DEFAULT_BITBUCKET_GIT_USERNAME}:read-token-secret@git.example.com/scm/project/rulesets.git`,
    );
  });

  it('replaces credentials already present in the URL', () => {
    expect(
      buildAuthenticatedGitCloneUrl(
        'https://old:pass@git.example.com/scm/project/repo.git',
        'read-token-new',
      ),
    ).toBe(
      `https://${DEFAULT_BITBUCKET_GIT_USERNAME}:read-token-new@git.example.com/scm/project/repo.git`,
    );
  });
});

describe('resolveGitCloneUrl', () => {
  it('uses the clean URL when no token is provided', () => {
    expect(
      resolveGitCloneUrl(
        'https://x-token-auth:old@git.example.com/scm/project/repo.git',
      ),
    ).toBe('https://git.example.com/scm/project/repo.git');
  });

  it('injects the token when provided', () => {
    expect(
      resolveGitCloneUrl(
        'https://git.example.com/scm/project/repo.git',
        'read-token',
      ),
    ).toBe(
      `https://${DEFAULT_BITBUCKET_GIT_USERNAME}:read-token@git.example.com/scm/project/repo.git`,
    );
  });
});
