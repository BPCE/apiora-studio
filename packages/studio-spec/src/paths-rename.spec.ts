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
