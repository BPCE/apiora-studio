import { describe, expect, it } from 'vitest';

import {
  deriveGitSourceFromRawUrl,
  suggestRulesetName,
} from './ruleset-git-source.util';

describe('deriveGitSourceFromRawUrl', () => {
  it('parses short GitHub raw URLs', () => {
    expect(
      deriveGitSourceFromRawUrl(
        'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/main/rulesets/main-universal-ruleset.yaml',
      ),
    ).toEqual({
      repoUrl: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
      ref: 'main',
      entryPath: 'rulesets/main-universal-ruleset.yaml',
    });
  });

  it('parses refs/heads GitHub raw URLs', () => {
    expect(
      deriveGitSourceFromRawUrl(
        'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/refs/heads/main/rulesets/main-ruleset.yaml',
      ),
    ).toEqual({
      repoUrl: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
      ref: 'main',
      entryPath: 'rulesets/main-ruleset.yaml',
    });
  });

  it('returns null for non-GitHub URLs', () => {
    expect(deriveGitSourceFromRawUrl('https://example.com/x.yaml')).toBeNull();
  });
});

describe('suggestRulesetName', () => {
  it('humanizes the entry file name', () => {
    expect(suggestRulesetName('rulesets/main-universal-ruleset.yaml')).toBe(
      'Main Universal Ruleset',
    );
  });
});
