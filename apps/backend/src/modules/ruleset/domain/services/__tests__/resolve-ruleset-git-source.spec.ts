import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';
import { resolveRulesetGitSource } from '@modules/ruleset/domain/services/resolve-ruleset-git-source';

describe('[UNIT] resolveRulesetGitSource', () => {
  it('returns explicit Git fields', () => {
    expect(
      resolveRulesetGitSource({
        repoUrl: 'https://github.com/org/rulesets.git',
        ref: 'develop',
        entryPath: '/rulesets/main.yaml',
      }),
    ).toEqual({
      repoUrl: 'https://github.com/org/rulesets.git',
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

  it('strips credentials pasted into the repository URL', () => {
    expect(
      resolveRulesetGitSource({
        repoUrl:
          'https://x-token-auth:read-token-secret@git.example.com/scm/project/repo.git',
        ref: 'main',
      }),
    ).toEqual({
      repoUrl: 'https://git.example.com/scm/project/repo.git',
      ref: 'main',
    });
  });

  it('throws when repoUrl is missing', () => {
    expect(() => resolveRulesetGitSource({})).toThrow(RulesetValidationError);
  });

  it('rejects non-HTTPS repository URLs outside the test fixture exception', () => {
    expect(() =>
      resolveRulesetGitSource({
        repoUrl: 'http://127.0.0.1/internal-repository.git',
      }),
    ).toThrow('Repository URL must use HTTPS');
  });
});
