import { expect, it } from 'vitest';
import { parse } from 'yaml';

import { renameApiPath } from './paths-rename';

const source = `openapi: 3.1.0
info: {title: API, version: 1.0.0}
paths:
  '/accounts': # path comment
    parameters: [{name: id, in: query}]
    x-extra: { untouched: true }
    get:
      description: |+
        Keep /accounts

      responses: &responses {'200': { description: OK }}
      security: []
    post: {responses: *responses, security: [{token: []}]}
    head: {responses: *responses}
  /occupied: {}
x-apiora-endpoints:
  endpoints:
    - {path: /accounts, method: GET}
    - {path: /accounts, method: POST}
`;

it.each(['\n', '\r\n'])('keeps every operation and unrelated source byte with %j', (eol) => {
  const input = source.replaceAll('\n', eol);
  const doc = parse(input);
  const result = renameApiPath(doc, input, '/accounts', '/customers');
  expect(result?.persistedYaml).toBe(
    input
      .replace("'/accounts'", '"/customers"')
      .replaceAll('path: /accounts', 'path: "/customers"'),
  );
  if (!result) throw new Error('Rename rejected');
  expect(parse(result.exportYaml)).toEqual(result?.doc);
  expect(result?.doc.paths['/customers']).toEqual(doc.paths['/accounts']);
  expect(result?.yamlDocument.source).toBe(result?.persistedYaml);
  expect(Object.keys(doc.paths)).toEqual(['/accounts', '/occupied']);
});
it('refuses collisions and shared keys without rebuilding paths', () => {
  expect(renameApiPath(parse(source), source, '/accounts', '/occupied')).toBeNull();
  const anchored = source.replace("'/accounts'", '&name /accounts');
  expect(renameApiPath(parse(anchored), anchored, '/accounts', '/customers')).toBeNull();
});

const linked = source.replace(
  '  /occupied: {}',
  `  /occupied:
    $ref: '#/paths/~1accounts' # keep this comment
  /other:
    get:
      operationRef: '#/paths/~1accounts/get'
      description: '#/paths/~1accounts'
      example: { $ref: '#/paths/~1accounts' }
      x-note: { $ref: '#/paths/~1accounts' }
      external: { $ref: 'external.yaml#/paths/~1accounts' }
      different: { $ref: '#/paths/~1accountsExtra' }`,
);

it('retargets only local path pointers, including descendants, in the session and source', () => {
  const result = renameApiPath(parse(linked), linked, '/accounts', '/customers');
  if (!result) throw new Error('Rename rejected');
  const exported = parse(result.exportYaml);
  expect(exported.paths['/occupied'].$ref).toBe('#/paths/~1customers');
  expect(exported.paths['/other'].get.operationRef).toBe('#/paths/~1customers/get');
  expect(exported.paths['/other'].get).toEqual({
    ...parse(linked).paths['/other'].get,
    operationRef: '#/paths/~1customers/get',
  });
  expect(result.exportYaml).toContain('# keep this comment');
  expect(result.doc).toEqual(exported);
  expect(parse(result.persistedYaml).paths).toEqual(exported.paths);
});

it('decodes the fragment once, escapes pointer tokens and preserves the nested target', () => {
  const input = linked
    .replaceAll("'/accounts'", "'/a~b/{id}%2F'")
    .replaceAll('path: /accounts,', "path: '/a~b/{id}%2F',")
    .replaceAll('#/paths/~1accounts', '#%2Fpaths%2F~1a~0b~1%7Bid%7D%252F');
  const result = renameApiPath(parse(input), input, '/a~b/{id}%2F', '/c~/é%20');
  expect(result?.doc.paths['/occupied']).toEqual({ $ref: '#/paths/~1c~0~1%C3%A9%2520' });
  expect(result?.doc.paths['/other']).toMatchObject({
    get: { operationRef: '#/paths/~1c~0~1%C3%A9%2520/get' },
  });
});

it.each([
  "  /alias: { $ref: &target '#/paths/~1accounts' }\n  /use: { $ref: *target }",
  "  /alias: &shared { $ref: '#/paths/~1accounts' }\n  /use: *shared",
  '  /alias: { $ref: *pointer }',
])('refuses protected references atomically: %s', (item) => {
  const input =
    "x-pointer: &pointer '#/paths/~1accounts'\n" + source.replace('  /occupied: {}', item);
  const doc = parse(input);
  expect(renameApiPath(doc, input, '/accounts', '/customers')).toBeNull();
  expect(doc).toEqual(parse(input));
});

it('rejects a Path Item alias whose reference is defined inside an extension', () => {
  const input =
    "x-item: &item { $ref: '#/paths/~1accounts' }\n" +
    source.replace('  /occupied: {}', '  /occupied: *item');
  expect(renameApiPath(parse(input), input, '/accounts', '/customers')).toBeNull();
});
