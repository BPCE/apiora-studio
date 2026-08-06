import { describe, expect, it } from 'vitest';

import { createNewModelingModel } from '@apiora/studio-spec';
import { buildSchemaRefCatalog, filterSchemaRefCatalog } from './modeling-schema-ref-picker.data';

describe('buildSchemaRefCatalog', () => {
  it('lists project modeling models only', () => {
    const model = createNewModelingModel('Model1');
    model.name = 'Model1';

    const catalog = buildSchemaRefCatalog([model]);

    expect(catalog).toEqual([{ name: 'Model1', ref: '#/components/schemas/Model1' }]);
  });

  it('merges passthrough OpenAPI schema names without duplicates', () => {
    const model = createNewModelingModel('User');
    model.name = 'User';

    const catalog = buildSchemaRefCatalog([model], ['LegacyDto', 'User']);

    expect(catalog).toEqual([
      { name: 'LegacyDto', ref: '#/components/schemas/LegacyDto' },
      { name: 'User', ref: '#/components/schemas/User' },
    ]);
  });

  it('ignores models with empty names', () => {
    const model = createNewModelingModel('x');
    model.name = '   ';

    expect(buildSchemaRefCatalog([model])).toEqual([]);
  });
});

describe('filterSchemaRefCatalog', () => {
  it('filters by name or ref', () => {
    const catalog = [
      { name: 'User', ref: '#/components/schemas/User' },
      { name: 'Order', ref: '#/components/schemas/Order' },
    ];

    expect(filterSchemaRefCatalog(catalog, 'order')).toEqual([
      { name: 'Order', ref: '#/components/schemas/Order' },
    ]);
  });
});
