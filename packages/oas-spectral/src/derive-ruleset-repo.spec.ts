import { describe, expect, it } from 'vitest';

import {
  deriveGitHubRepoFromRawUrl,
  deriveRulesetGitSourceFromUrl,
} from './derive-ruleset-repo';

describe('deriveGitHubRepoFromRawUrl', () => {
  it('derives repo and ref from short GitHub raw paths', () => {
    expect(
      deriveGitHubRepoFromRawUrl(
        'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/main/rulesets/main-universal-ruleset.yaml',
      ),
    ).toEqual({
      repoUrl: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
      ref: 'main',
    });
  });

  it('derives repo and ref from refs/heads GitHub raw paths', () => {
    expect(
      deriveGitHubRepoFromRawUrl(
        'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/refs/heads/main/rulesets/main-universal-ruleset.yaml',
      ),
    ).toEqual({
      repoUrl: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
      ref: 'main',
    });
  });
});

describe('deriveRulesetGitSourceFromUrl', () => {
  it('returns entryPath from GitHub raw URLs', () => {
    expect(
      deriveRulesetGitSourceFromUrl(
        'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/main/rulesets/main-universal-ruleset.yaml',
      ),
    ).toEqual({
      repoUrl: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
      ref: 'main',
      entryPath: 'rulesets/main-universal-ruleset.yaml',
    });
  });

  it('handles refs/heads in GitHub raw URLs', () => {
    expect(
      deriveRulesetGitSourceFromUrl(
        'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/refs/heads/develop/rulesets/main-businessapi-ruleset.yaml',
      ),
    ).toEqual({
      repoUrl: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
      ref: 'develop',
      entryPath: 'rulesets/main-businessapi-ruleset.yaml',
    });
  });

  it('maps Git clone URLs without forcing an entry path', () => {
    expect(
      deriveRulesetGitSourceFromUrl(
        'https://bitbucket.example.com/scm/bpce/rulesets.git',
        'release/1.0',
      ),
    ).toEqual({
      repoUrl: 'https://bitbucket.example.com/scm/bpce/rulesets.git',
      ref: 'release/1.0',
    });
  });

  it('returns null for file URLs', () => {
    expect(
      deriveRulesetGitSourceFromUrl('file:///tmp/ruleset.yaml'),
    ).toBeNull();
  });
});
