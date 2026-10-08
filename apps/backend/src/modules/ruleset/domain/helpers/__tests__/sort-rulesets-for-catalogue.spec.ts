import { sortRulesetsForCatalogue } from '../sort-rulesets-for-catalogue';

import type { RulesetModel } from '../../models/ruleset.model';

const ruleset = (
  overrides: Partial<RulesetModel> & Pick<RulesetModel, 'id' | 'name' | 'slug'>,
): RulesetModel => ({
  description: '',
  source: 'uploaded',
  isPlatformDefault: false,
  storageKey: 'catalog/x/ruleset.yaml',
  git: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

describe('[UNIT] sortRulesetsForCatalogue', () => {
  it('orders Business API -> Universal -> Main then customs by updatedAt', () => {
    const items = [
      ruleset({
        id: '1',
        name: 'digitalocean',
        slug: 'digitalocean',
        updatedAt: new Date('2026-02-01T00:00:00.000Z'),
      }),
      ruleset({
        id: '2',
        name: 'Main',
        slug: 'bpce-main',
        source: 'builtin',
      }),
      ruleset({
        id: '3',
        name: 'adidas',
        slug: 'adidas',
        updatedAt: new Date('2026-03-01T00:00:00.000Z'),
      }),
      ruleset({
        id: '4',
        name: 'Business API (default)',
        slug: 'bpce-business-api',
        source: 'builtin',
        isPlatformDefault: true,
      }),
      ruleset({
        id: '5',
        name: 'Universal',
        slug: 'bpce-universal',
        source: 'builtin',
      }),
    ];

    expect(sortRulesetsForCatalogue(items).map((item) => item.slug)).toEqual([
      'bpce-business-api',
      'bpce-universal',
      'bpce-main',
      'adidas',
      'digitalocean',
    ]);
  });
});
