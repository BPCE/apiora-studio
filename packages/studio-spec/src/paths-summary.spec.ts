import { expect, it } from 'vitest';
import { parse } from 'yaml';

import { updateApiPathSummaries } from './paths-summary';

const SOURCE = `openapi: 3.1.0
info: { title: Accounts API, version: 1.0.0 }
x-response: &response { description: Success }
paths:
  /accounts:
    parameters: [{ name: locale, in: query, schema: { type: string } }]
    get: # Keep operation comment
      summary: List accounts
      operationId: listAccounts
      tags: [Accounts]
      responses: { '200': *response }
      x-operation: { keep: true }
components:
  schemas:
    Flag: false
`;
it('patches the action of an existing operation without rebuilding unrelated YAML', () => {
  const entry = { doc: parse(SOURCE), exportYaml: SOURCE, persistedYaml: SOURCE };
  const result = updateApiPathSummaries(entry, [
    { path: '/accounts', method: 'GET', action: 'List active accounts', tag: '' },
  ]);
  if (!result) throw new Error('Summary patch rejected');
  const expected = parse(SOURCE);
  expected.paths['/accounts'].get.summary = 'List active accounts';
  expect(parse(result.persistedYaml)).toEqual(expected);
  expect(result.doc).toEqual(expected);
  expect(result.persistedYaml).toContain('# Keep operation comment');
  expect(result.persistedYaml).toContain('&response');
  expect(result.persistedYaml).toContain('*response');
  expect(entry.doc.paths['/accounts'].get.summary).toBe('List accounts');
});
it('rejects unchanged actions, missing operations and editing a shared operation anchor', () => {
  const entry = { doc: parse(SOURCE), exportYaml: SOURCE, persistedYaml: SOURCE };
  const row = { path: '/accounts', method: 'GET' as const, action: 'List accounts', tag: '' };
  expect(updateApiPathSummaries(entry, [row])).toBeNull();
  expect(updateApiPathSummaries(entry, [{ ...row, path: '/missing' }])).toBeNull();
  const source = `openapi: 3.1.0\ninfo: {title: API, version: 1.0.0}\npaths:\n  /accounts:\n    get: &operation {summary: Accounts, responses: {}}\n    post: *operation\n`;
  expect(
    updateApiPathSummaries({ doc: parse(source), exportYaml: source, persistedYaml: source }, [
      { ...row, action: 'Changed' },
    ]),
  ).toBeNull();
});
