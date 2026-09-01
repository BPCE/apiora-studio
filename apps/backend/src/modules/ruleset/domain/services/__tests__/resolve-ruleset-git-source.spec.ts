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

  it('defaults ref to main and omits entryPath when unset', () => {
    expect(
      resolveRulesetGitSource({
        repoUrl: 'https://github.com/digitalocean/openapi.git',
      }),
    ).toEqual({
      repoUrl: 'https://github.com/digitalocean/openapi.git',
      ref: 'main',
    });
  });

  it('throws when repoUrl is missing', () => {
    expect(() => resolveRulesetGitSource({})).toThrow(RulesetValidationError);
  });
});
