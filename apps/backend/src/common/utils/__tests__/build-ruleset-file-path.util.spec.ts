import { buildRulesetFilePath } from '../build-ruleset-file-path.util';

describe('buildRulesetFilePath', () => {
  it('resolves a catalogue storage key under the storage root', () => {
    expect(
      buildRulesetFilePath(
        '/var/storage',
        'catalog/rulesets-global/rs-1/ruleset.yaml',
      ),
    ).toBe('/var/storage/catalog/rulesets-global/rs-1/ruleset.yaml');
  });
});
