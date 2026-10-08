import { describe, expect, it } from 'vitest';

import type { Ruleset } from '@apiora/contracts';

import {
  partitionRulesetOptions,
  platformDefaultRuleset,
} from './partition-ruleset-options';

const base = {
  description: '',
  git: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as const;

const ruleset = (overrides: Partial<Ruleset> & Pick<Ruleset, 'id' | 'name' | 'slug'>): Ruleset => ({
  source: 'uploaded',
  isPlatformDefault: false,
  ...base,
  ...overrides,
});

describe('partitionRulesetOptions', () => {
  it('orders presets Business API -> Universal -> Main then customs by name', () => {
    const items = [
      ruleset({
        id: 'c1',
        name: 'digitalocean',
        slug: 'digitalocean',
        source: 'uploaded',
      }),
      ruleset({
        id: 'm1',
        name: 'Main',
        slug: 'bpce-main',
        source: 'builtin',
      }),
      ruleset({
        id: 'b1',
        name: 'Business API (default)',
        slug: 'bpce-business-api',
        source: 'builtin',
        isPlatformDefault: true,
      }),
      ruleset({
        id: 'c2',
        name: 'adidas',
        slug: 'adidas',
        source: 'uploaded',
      }),
      ruleset({
        id: 'u1',
        name: 'Universal',
        slug: 'bpce-universal',
        source: 'builtin',
      }),
    ];

    const { presets, customs } = partitionRulesetOptions(items);

    expect(presets.map((item) => item.slug)).toEqual([
      'bpce-business-api',
      'bpce-universal',
      'bpce-main',
    ]);
    expect(customs.map((item) => item.name)).toEqual(['adidas', 'digitalocean']);
  });

  it('finds platform default by flag then Business API slug', () => {
    expect(
      platformDefaultRuleset([
        ruleset({
          id: 'b1',
          name: 'Business API (default)',
          slug: 'bpce-business-api',
          source: 'builtin',
          isPlatformDefault: true,
        }),
      ])?.slug,
    ).toBe('bpce-business-api');
  });
});
