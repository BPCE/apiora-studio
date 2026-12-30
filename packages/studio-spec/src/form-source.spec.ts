import { describe, expect, it } from 'vitest';
import { patchFormSource } from './form-source';

const source = '\uFEFFopenapi: 3.1.0\r\ninfo: {title: Store, version: v1}\r\npaths: {}\r\n';
const needs = ['x-apiora-needs'];
const change = {
  path: needs,
  before: { whos: 'old', what: 'derived' },
  after: { whos: 'new', what: 'derived' },
};

describe('form intent against the current source', () => {
  it('does not persist derived defaults', () => {
    const result = patchFormSource(source, [change]);
    expect(result.persistedYaml).toBe(
      source + 'x-apiora-needs:\r\n  apioraNeedsVersion: 1\r\n  whos: "new"\r\n',
    );
    expect(result.exportYaml).toBe(source);
  });
  it('edits only the requested range across successive mutations', () => {
    const yaml =
      source +
      'tags: [{name: store}] # 🐾\r\nx-apiora-needs:\r\n  whos: old # keep\r\nx-apiora-custom: {schemaRef: "#/custom"}\r\n';
    const result = patchFormSource(yaml, [change]);
    expect(result.persistedYaml).toBe(yaml.replace('old', 'new'));
    const next = patchFormSource(result.persistedYaml, [
      { path: ['info', 'title'], before: 'Store', after: 'Catalog' },
    ]);
    expect(next.persistedYaml).toBe(result.persistedYaml.replace('Store', 'Catalog'));
  });
  it('refuses edits that would implicitly mutate a shared mapping', () => {
    const yaml = source + 'x-apiora-needs: &shared {whos: old}\r\nx-other: *shared\r\n';
    expect(() => patchFormSource(yaml, [change])).toThrow();
  });
});

it('matches private endpoint rows by operation even when their order differs', () => {
  const first = { id: 'a', path: '/customers', method: 'get', description: 'Original' };
  const second = { id: 'b', path: '/orders', method: 'get', description: 'Other' };
  const yaml =
    source +
    'x-apiora-endpoints:\r\n  endpoints:\r\n    - {path: /orders, method: GET, description: Other}\r\n    - {path: /customers, method: GET, description: Original}\r\n';
  const result = patchFormSource(yaml, [
    {
      path: ['x-apiora-endpoints'],
      before: { endpoints: [first, second] },
      after: { endpoints: [{ ...first, description: 'Updated' }, second] },
    },
  ]);
  expect(result.persistedYaml).toBe(yaml.replace('Original', 'Updated'));
});

it('appends a newly edited operation without rebuilding other private rows', () => {
  const yaml =
    source +
    'x-apiora-endpoints:\r\n  apioraEndpointsVersion: 1\r\n  endpoints:\r\n    - {path: /orders, method: GET, custom: keep}\r\n';
  const row = { id: 'ep-2', path: '/customers', method: 'GET', operationId: 'listCustomers' };
  const after = { ...row, operationId: 'reviewCustomers' };
  const change = {
    path: ['x-apiora-endpoints'],
    before: { endpoints: [row] },
    after: { endpoints: [after] },
  };
  const result = patchFormSource(yaml, [change]);
  expect(result.yamlDocument.fork().getIn(['x-apiora-endpoints', 'endpoints', 0, 'custom'])).toBe(
    'keep',
  );
  expect(
    result.yamlDocument.fork().getIn(['x-apiora-endpoints', 'endpoints', 1, 'operationId']),
  ).toBe('reviewCustomers');
  const removed = patchFormSource(result.persistedYaml, [
    { ...change, before: change.after, after: { endpoints: [] } },
  ]);
  expect(removed.yamlDocument.fork().getIn(['x-apiora-endpoints', 'endpoints', 0, 'custom'])).toBe(
    'keep',
  );
  expect(removed.yamlDocument.fork().hasIn(['x-apiora-endpoints', 'endpoints', 1])).toBe(false);
});

it('retains existing native parameter extensions when appending an input', () => {
  const original = { name: 'filter', in: 'query', schema: { type: 'string' } };
  const added = { name: 'limit', in: 'query', schema: { type: 'integer' } };
  const yaml =
    'openapi: 3.1.0\npaths:\n  /items:\n    get:\n      parameters:\n        - {name: filter, in: query, schema: {type: string}, x-custom: opaque}\n';
  const path = ['paths', '/items', 'get', 'parameters'];
  const result = patchFormSource(yaml, [{ path, before: [original], after: [original, added] }]);
  expect(result.yamlDocument.fork().getIn([...path, 0, 'x-custom'])).toBe('opaque');
  expect(result.yamlDocument.fork().getIn([...path, 1, 'name'])).toBe('limit');
});
