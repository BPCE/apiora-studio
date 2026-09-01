import { formatRulesetInUseMessage } from '@modules/ruleset/domain/services/format-ruleset-in-use-message';

describe('[UNIT] formatRulesetInUseMessage', () => {
  it('names a single project', () => {
    expect(
      formatRulesetInUseMessage([{ id: 'p-1', title: 'Retail API' }]),
    ).toBe('Ruleset is still selected by project "Retail API"');
  });

  it('lists two projects', () => {
    expect(
      formatRulesetInUseMessage([
        { id: 'p-1', title: 'Retail API' },
        { id: 'p-2', title: 'Partner API' },
      ]),
    ).toBe(
      'Ruleset is still selected by projects "Retail API" and "Partner API"',
    );
  });
});
