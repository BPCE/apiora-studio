import { randomUUID } from 'node:crypto';

import { rulesetSourceLocation } from '../ruleset-source-location';

const RULESET_ID = randomUUID();
const SOURCE_ID = randomUUID();
const CATALOG_PREFIX = `catalog/rulesets-global/${RULESET_ID}`;

describe('Ruleset source identities', () => {
  it('preserves legacy repository folders named sources', () => {
    for (const entry of [
      'rulesets/main.yaml',
      'sources/common.yaml',
      'sources/shared/main.yaml',
    ]) {
      expect(rulesetSourceLocation(`${CATALOG_PREFIX}/${entry}`)).toEqual({
        prefix: CATALOG_PREFIX,
        entry,
      });
    }
  });

  it('recognizes the unique identity of a new source tree', () => {
    const prefix = `${CATALOG_PREFIX}/sources/${SOURCE_ID}`;
    expect(rulesetSourceLocation(`${prefix}/nested/main.yaml`)).toEqual({
      prefix,
      entry: 'nested/main.yaml',
    });
  });

  it('refuses traversal rather than materializing an unrelated file', () => {
    for (const entry of [
      '../main.yaml',
      'nested/../main.yaml',
      'nested\\main.yaml',
    ]) {
      expect(() => rulesetSourceLocation(`${CATALOG_PREFIX}/${entry}`)).toThrow(
        'Invalid ruleset source key',
      );
    }
  });
});
