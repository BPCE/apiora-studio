import type { Ruleset, RulesetDetail } from './ruleset.types';

/** TODO: remove — dev fixtures for admin rulesets UX testing. */
export const DEV_MOCK_RULESET_IDS = new Set([
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
]);

const now = '2026-08-28T08:00:00.000Z';

export const DEV_MOCK_RULESETS: Ruleset[] = [
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    name: 'Retail API rules',
    slug: 'retail-api-rules',
    description: 'Spectral rules for retail OpenAPI contracts (mock).',
    source: 'uploaded',
    isPlatformDefault: false,
    createdAt: '2026-08-20T10:00:00.000Z',
    updatedAt: now,
  },
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    name: 'Corporate banking strict',
    slug: 'corporate-banking-strict',
    description: 'Stricter lint profile for corporate APIs (mock).',
    source: 'uploaded',
    isPlatformDefault: false,
    createdAt: '2026-08-22T12:00:00.000Z',
    updatedAt: '2026-08-26T09:15:00.000Z',
  },
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
    name: 'Partner sandbox lite',
    slug: 'partner-sandbox-lite',
    description: 'Relaxed ruleset for partner sandbox projects (mock).',
    source: 'uploaded',
    isPlatformDefault: false,
    createdAt: '2026-08-24T16:45:00.000Z',
    updatedAt: '2026-08-27T11:20:00.000Z',
  },
];

export const isDevMockRulesetId = (id: string): boolean => DEV_MOCK_RULESET_IDS.has(id);

export const appendDevMockRulesets = (items: Ruleset[]): Ruleset[] => {
  const existing = new Set(items.map((item) => item.id));
  const mocks = DEV_MOCK_RULESETS.filter((item) => !existing.has(item.id));
  return [...items, ...mocks];
};

export const buildDevMockRulesetDetail = (
  ruleset: Ruleset,
  patch: Partial<RulesetDetail> = {},
): RulesetDetail => ({
  ...ruleset,
  content: 'extends:\n  - spectral:oas\nrules: {}\n',
  ...patch,
});
