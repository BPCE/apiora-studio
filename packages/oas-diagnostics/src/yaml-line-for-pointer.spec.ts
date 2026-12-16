import { describe, expect, it } from 'vitest';

import { attachYamlPositions } from './attach-positions';
import { spectralPathToJsonPointer } from './spectral-path-to-json-pointer';
import { yamlLineForPointer } from './yaml-line-for-pointer';

const SAMPLE = `openapi: 3.0.3
info:
  title: Orders
  version: 1.0.0
paths:
  /orders:
    get:
      responses:
        "400":
          description: bad
          content:
            application/problem+json:
              schema:
                $ref: "#/components/schemas/Problem"
    post:
      requestBody:
        content:
          application/json:
            schema:
              properties:
                status:
                  type: string
                  enum: [pending, done]
components:
  schemas:
    Problem:
      type: object
      properties:
        status:
          type: integer
`;

describe('yamlLineForPointer', () => {
  it('follows $ref into components for deep schema properties', () => {
    expect(
      yamlLineForPointer(
        SAMPLE,
        '#/paths/~1orders/get/responses/400/content/application~1problem+json/schema/properties/status',
      ),
    ).toBe(28);
  });

  it('lands on the enum key for inline sequence indexes', () => {
    expect(
      yamlLineForPointer(
        SAMPLE,
        '#/paths/~1orders/post/requestBody/content/application~1json/schema/properties/status/enum/0',
      ),
    ).toBe(22);
  });

  it('returns the deepest parent when a tail segment cannot be resolved', () => {
    expect(
      yamlLineForPointer(
        SAMPLE,
        '#/paths/~1orders/get/responses/400/content/application~1problem+json/schema/properties/missing',
      ),
    ).toBe(27);
  });
});

describe('attachYamlPositions', () => {
  it('replaces document-root Spectral lines with pointer-resolved lines via $ref', () => {
    const [diagnostic] = attachYamlPositions(
      [
        {
          severity: 'error',
          code: 'datatypes-missing-integer-format',
          path: '#/paths/~1orders/get/responses/400/content/application~1problem+json/schema/properties/status',
          message: 'Format must be specified for an integer property.',
          line: 1,
          column: 1,
        },
      ],
      SAMPLE,
    );

    expect(diagnostic?.line).toBe(29);
    expect(diagnostic?.column).toBe(1);
  });

  it('keeps a precise non-root Spectral line', () => {
    const [diagnostic] = attachYamlPositions(
      [
        {
          severity: 'warn',
          code: 'datatypes-upper-case-enums',
          path: '#/paths/~1orders/post/requestBody/content/application~1json/schema/properties/status/enum/0',
          message: 'Enums should be UPPERCASE',
          line: 42,
          column: 11,
        },
      ],
      SAMPLE,
    );

    expect(diagnostic?.line).toBe(42);
    expect(diagnostic?.column).toBe(11);
  });
});

describe('YAML subtree boundaries', () => {
  it('does not find a missing child in a sibling model', () => {
    const yaml =
      'components:\n  schemas:\n    Customer:\n      type: object\n    Account:\n      properties:\n        name: {type: string}\n';
    expect(yamlLineForPointer(yaml, '#/components/schemas/Customer/properties/name')).toBe(2);
  });
});

describe('AST source positions', () => {
  it.each([
    ['empty key', '"":\n  name: value\n', '#//name', 1],
    [
      'numeric map key',
      'responses:\n  200:\n    description: OK\n',
      '#/responses/200/description',
      2,
    ],
    ['escaped pointer', '"a/b":\n  "~name": value\n', '#/a~1b/~0name', 1],
    [
      'URI fragment in a local ref',
      '"a b":\n  "c/d": value\nschema: {$ref: "#/a%20b"}\n',
      '#/schema/c~1d',
      1,
    ],
    ['quoted escaped key', '"a\\"b":\n  name: value\n', '/a"b/name', 1],
    ['flow mapping', 'schemas: {Customer: {type: string}}\n', '#/schemas/Customer/type', 0],
    ['flow sequence', 'enum: [first, second]\n', '#/enum/1', 0],
    [
      'nested arrays',
      'items:\n  - names:\n      - first\n      - second\n  - names: [third]\n',
      '#/items/0/names/1',
      3,
    ],
    [
      'nested array boundary',
      'items:\n  - names:\n      - first\n  - name: second\n',
      '#/items/1/name',
      3,
    ],
    ['absent array child', 'items:\n  - names: [first]\nnext: [other]\n', '#/items/4/name', 0],
    [
      'anchor child',
      'source: &source\n  properties:\n    name: {type: string}\nalias: *source\n',
      '#/alias/properties/name',
      2,
    ],
    ['alias cycle', 'source: &source\n  child: *source\n', '#/source/child/child/child/name', 1],
    ['ref cycle', 'first: {$ref: "#/second"}\nsecond: {$ref: "#/first"}\n', '#/first/missing', 0],
    [
      'external ref is opaque',
      'schema:\n  $ref: https://blocked.invalid/model.yaml\nother:\n  type: string\n',
      '#/schema/type',
      0,
    ],
    ['incomplete source', 'info:\n  title: [unclosed\n', '#/info/title', 1],
    ['duplicate source key', 'info:\n  title: First\n  title: Second\n', '#/info/title', 1],
    ['CRLF', 'info:\r\n  title: Demo\r\n', '#/info/title', 1],
    ['root empty key', '"": value\n', '#/', 0],
    ['missing root child', 'info: {}\n', '#/paths', null],
    ['invalid escape', 'info: {}\n', '#/bad~2key', null],
    ['invalid fragment', 'info: {}\n', '#/bad%ZZ', null],
  ])('resolves %s', (_name, source, pointer, line) => {
    expect(yamlLineForPointer(source, pointer)).toBe(line);
  });

  it('does not cross into a second YAML document', () => {
    expect(yamlLineForPointer('info: {}\n---\npaths: {}\n', '#/paths')).toBeNull();
  });
});

it('resolves a finite path through a recursive alias without expanding it', () => {
  const source = 'root: &root\n  name: value\n  child: *root\n';
  expect(yamlLineForPointer(source, '#/root/child/child/name')).toBe(1);
});

it('resolves an anchored scalar used as a mapping key at the alias occurrence', () => {
  const source = 'name: &field title\ninfo:\n  *field : Demo\n';
  expect(yamlLineForPointer(source, '#/info/title')).toBe(2);
});

it.each(['%', '%2F', '%20', 'a/b~c%2F'])('round-trips an internal pointer containing %s', (key) => {
  const source = `paths:\n  ${JSON.stringify('/' + key)}:\n    get: {}\n`;
  expect(yamlLineForPointer(source, spectralPathToJsonPointer(['paths', '/' + key, 'get']))).toBe(
    2,
  );
});

it('follows the same recursive ref again after consuming finite path segments', () => {
  const source =
    'components:\n  schemas:\n    Node:\n      properties:\n        name: {type: string}\n        child: {$ref: "#/components/schemas/Node"}\n';
  expect(
    yamlLineForPointer(
      source,
      '#/components/schemas/Node/properties/child/properties/child/properties/name',
    ),
  ).toBe(4);
});

it('terminates refs whose expansion grows without consuming the original path', () => {
  const source = 'A: {$ref: "#/A/missing"}\n';
  expect(yamlLineForPointer(source, '#/A/name')).toBe(0);
});
