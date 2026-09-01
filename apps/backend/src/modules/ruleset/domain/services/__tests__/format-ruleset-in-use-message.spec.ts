import { formatRulesetInUseMessage } from '@modules/ruleset/domain/services/format-ruleset-in-use-message';

describe('[UNIT] formatRulesetInUseMessage', () => {
  it('names a single project', () => {
    expect(
      formatRulesetInUseMessage([{ id: 'p-1', title: 'Retail API' }]),
    ).toBe('Ruleset is still selected by project "Retail API"');
  });

  it('truncates when more than one project uses the ruleset', () => {
    expect(
      formatRulesetInUseMessage([
        { id: 'p-1', title: 'Retail API' },
        { id: 'p-2', title: 'Partner API' },
      ]),
    ).toBe(
      'Ruleset is still selected by project "Retail API" and 1 more project',
    );

    expect(
      formatRulesetInUseMessage([
        { id: 'p-1', title: 'Orders with lists' },
        { id: 'p-2', title: 'lllarpaz,rpaz.pr' },
        { id: 'p-3', title: 'tete' },
      ]),
    ).toBe(
      'Ruleset is still selected by project "Orders with lists" and 2 more projects',
    );
  });
});
