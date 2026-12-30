import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { ModelingYamlDocument } from './modeling-yaml-document';
import { reorderApiPaths } from './paths-order';
import { listModelingExplorerRoutes } from './endpoints-parse';
import { resolvePathRowsFromOpenApiPaths } from './paths';

const SOURCE = `openapi: 3.1.0
info: { title: Customer API, version: 1.0.0 }
x-shared: &shared { description: Success }
paths:
  /customers:
    parameters: [{ name: locale, in: query, schema: { type: string } }]
    post: # Create customer
      operationId: createCustomer
      security: [{ oauth: [write] }]
      requestBody: { content: { application/json: { schema: { type: object } } } }
      responses: { '200': *shared }
      x-operation: { keep: true }
    x-path: { keep: true }
    get:
      operationId: listCustomers
      tags: [Customers]
      responses: { '200': *shared }
  /payments:
    put:
      operationId: updatePayment
      responses: { '200': *shared }
    delete:
      responses: { '204': { description: Deleted } }
  /accounts:
    get:
      responses: { '200': *shared }
components:
  schemas:
    Flag: false
    Scalar: { type: [string, 'null'], unevaluatedProperties: false }
`;

describe('native API path ordering', () => {
  it.each(['2.0', '3.0.3', '3.1.0'])(
    'moves an entire Path Item in %s without losing data',
    (version) => {
      const source = SOURCE.replace(
        'openapi: 3.1.0',
        version === '2.0' ? 'swagger: "2.0"' : `openapi: ${version}`,
      );
      const entry = { doc: parse(source), exportYaml: source, persistedYaml: source };
      const result = reorderApiPaths(
        entry,
        { method: 'PUT', path: '/payments' },
        { method: 'GET', path: '/customers' },
      );
      if (!result) throw new Error('Order patch rejected');
      expect(Object.keys(result.doc.paths)).toEqual(['/payments', '/customers', '/accounts']);
      expect(parse(result.persistedYaml)).toEqual(entry.doc);
      expect(result.doc).toEqual(entry.doc);
      expect(result.persistedYaml).toContain('# Create customer');
      expect(result.persistedYaml).toContain('&shared');
      expect(result.persistedYaml).toContain('*shared');
      expect(result.doc.paths['/customers']).toBe(entry.doc.paths['/customers']);
      expect(result.yamlDocument.source).toBe(result.persistedYaml);
      expect(entry.persistedYaml).toBe(source);
    },
  );

  it('moves methods within one Path Item and all projections follow native order', () => {
    const entry = { doc: parse(SOURCE), exportYaml: SOURCE, persistedYaml: SOURCE };
    const result = reorderApiPaths(
      entry,
      { method: 'GET', path: '/customers' },
      { method: 'POST', path: '/customers' },
      ModelingYamlDocument.parse(SOURCE),
    );
    if (!result) throw new Error('Order patch rejected');
    expect(Object.keys(result.doc.paths['/customers'])).toEqual([
      'parameters',
      'get',
      'post',
      'x-path',
    ]);
    expect(
      resolvePathRowsFromOpenApiPaths(result.doc.paths, null).map((row) => row.method),
    ).toEqual(['GET', 'POST', 'PUT', 'DELETE', 'GET']);
    expect(listModelingExplorerRoutes(null, result.doc.paths).map((row) => row.method)).toEqual([
      'GET',
      'POST',
      'PUT',
      'DELETE',
      'GET',
    ]);
    expect(parse(result.persistedYaml)).toEqual(entry.doc);
    expect(result.doc.paths['/customers'].get).toBe(entry.doc.paths['/customers'].get);
  });

  it('rejects no-ops, missing operations and unsafe alias reordering', () => {
    const entry = { doc: parse(SOURCE), exportYaml: SOURCE, persistedYaml: SOURCE };
    const target = { method: 'GET', path: '/customers' };
    expect(reorderApiPaths(entry, target, target)).toBeNull();
    expect(reorderApiPaths(entry, { method: 'PATCH', path: '/missing' }, target)).toBeNull();
    const source = `openapi: 3.1.0\ninfo: { title: API, version: 1.0.0 }\npaths:\n  /customers: &customer\n    get: { responses: {} }\n  /accounts: *customer\n`;
    expect(
      reorderApiPaths(
        { doc: parse(source), exportYaml: source, persistedYaml: source },
        { method: 'GET', path: '/accounts' },
        { method: 'GET', path: '/customers' },
      ),
    ).toBeNull();
  });
});

describe('Paths reordering at admission boundaries', () => {
  const paths = `openapi: 3.1.0
info: { title: Catalogue, version: 1.0.0 }
paths:
  /first:
    get: # Keep this inline
      responses: { '200': { description: OK } }
  /second:
    post:
      responses: { '201': { description: Created } }
`;
  const first = { method: 'GET', path: '/first' };
  const second = { method: 'POST', path: '/second' };
  it.each(['\n', '\r\n'])(
    'keeps exact lines and metadata through inverse moves with %j',
    (eol) => {
      const visible = (paths + '# padding\n'.repeat(20000 - paths.split('\n').length)).replaceAll(
        '\n',
        eol,
      );
      const privateBlock = 'x-apiora-needs: { whos: Reviewers }' + eol;
      const source = visible + privateBlock;
      const entry = { doc: parse(visible), exportYaml: visible, persistedYaml: source };
      const moved = reorderApiPaths(entry, first, second);
      if (!moved) throw Error('Expected an admissible move');
      expect(Object.keys(moved.doc.paths)).toEqual(['/second', '/first']);
      expect(moved.persistedYaml.split('\n')).toHaveLength(20001);
      expect(moved.persistedYaml).toBe(moved.exportYaml + privateBlock);
      expect(moved.persistedYaml).toContain('get: # Keep this inline');
      const restored = reorderApiPaths(moved, second, first, moved.yamlDocument);
      expect(restored?.persistedYaml).toBe(source);
    },
    15_000,
  );
  it('does not expand a full UTF-16 budget', () => {
    const source = (paths + '# 🚀').padEnd(499999, 'a') + '\n';
    const result = reorderApiPaths(
      { doc: parse(source), exportYaml: source, persistedYaml: source },
      second,
      first,
    );
    expect(result?.persistedYaml.length).toBe(500000);
    expect(Object.keys(parse(result?.persistedYaml ?? '').paths)).toEqual(['/second', '/first']);
  });
});
