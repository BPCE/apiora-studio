import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';
import { resolveRulesetGitSource } from '@modules/ruleset/domain/services/resolve-ruleset-git-source';

describe('[UNIT] resolveRulesetGitSource', () => {
  it('returns explicit Git fields', () => {
    expect(
      resolveRulesetGitSource({
        repoUrl: 'https://github.com/BPCE/rulesets.git',
        ref: 'develop',
        entryPath: '/rulesets/main.yaml',
      }),
    ).toEqual({
      repoUrl: 'https://github.com/BPCE/rulesets.git',
      ref: 'develop',
      entryPath: 'rulesets/main.yaml',
    });
  });

  it('derives Git source from a GitHub raw URL', () => {
    expect(
      resolveRulesetGitSource({
        sourceUrl:
          'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/refs/heads/main/rulesets/main-universal-ruleset.yaml',
      }),
    ).toEqual({
      repoUrl: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
      ref: 'main',
      entryPath: 'rulesets/main-universal-ruleset.yaml',
    });
  });

  it('accepts repoUrl alone for later auto-detection', () => {
    expect(
      resolveRulesetGitSource({
        repoUrl: 'https://github.com/digitalocean/openapi.git',
        ref: 'main',
      }),
    ).toEqual({
      repoUrl: 'https://github.com/digitalocean/openapi.git',
      ref: 'main',
    });
  });

  it('returns null for file URLs', () => {
    expect(
      resolveRulesetGitSource({
        sourceUrl: 'file:///tmp/ruleset.yaml',
      }),
    ).toBeNull();
  });

  it('throws when sourceUrl cannot be normalized', () => {
    expect(() =>
      resolveRulesetGitSource({
        sourceUrl: 'https://example.com/not-a-git-url',
      }),
    ).toThrow(RulesetValidationError);
  });
});
