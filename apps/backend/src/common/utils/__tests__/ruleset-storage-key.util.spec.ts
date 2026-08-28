import { buildRulesetStorageKey } from '../ruleset-storage-key.util';

describe('buildRulesetStorageKey', () => {
  it('builds the catalog storage key for a ruleset id', () => {
    expect(buildRulesetStorageKey('rs-1')).toBe(
      'catalog/rulesets-global/rs-1/ruleset.yaml',
    );
  });
});
