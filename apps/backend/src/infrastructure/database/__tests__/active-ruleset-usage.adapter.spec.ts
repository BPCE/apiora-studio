import { ActiveRulesetUsageAdapter } from '@infrastructure/database/active-ruleset-usage.adapter';
import { getDb } from '@infrastructure/database/drizzle.client';

jest.mock('@infrastructure/database/drizzle.client', () => ({
  getDb: jest.fn(),
}));

describe('[UNIT] ActiveRulesetUsageAdapter', () => {
  let adapter: ActiveRulesetUsageAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    adapter = new ActiveRulesetUsageAdapter();
  });

  it('lists project id/title bound to the ruleset', async () => {
    const rows = [
      { id: 'p-1', title: 'Retail API' },
      { id: 'p-2', title: 'Partner API' },
    ];
    const orderBy = jest.fn().mockResolvedValue(rows);
    const where = jest.fn().mockReturnValue({ orderBy });
    const from = jest.fn().mockReturnValue({ where });
    const select = jest.fn().mockReturnValue({ from });
    (getDb as jest.Mock).mockReturnValue({ select });

    const result = await adapter.listProjectsUsing('ruleset-1');

    expect(select).toHaveBeenCalled();
    expect(from).toHaveBeenCalled();
    expect(where).toHaveBeenCalled();
    expect(orderBy).toHaveBeenCalled();
    expect(result).toEqual(rows);
  });
});
