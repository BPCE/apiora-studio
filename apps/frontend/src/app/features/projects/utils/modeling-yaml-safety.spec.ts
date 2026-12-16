import { describe, expect, it } from 'vitest';

import { inspectModelingYaml } from './modeling-yaml-safety';

const HEADER =
  'openapi: 3.1.0\ninfo: { title: Graph API, version: 1.0.0 }\npaths: {}\ncomponents:\n  schemas:\n';

describe('native Modeling YAML safety', () => {
  it('distinguishes scalar $refs from YAML aliases', () => {
    expect(
      inspectModelingYaml(
        HEADER +
          '    Node: { type: object, properties: { self: { $ref: "#/components/schemas/Node" } } }\n',
      ).safe,
    ).toBe(true);
    expect(
      inspectModelingYaml(
        HEADER + '    Node: &node { type: object, properties: { self: *node } }\n',
      ).safe,
    ).toBe(false);
  });

  it('marks anchors and aliases in arrays/compositions read-only across schema boundaries', () => {
    const result = inspectModelingYaml(
      HEADER +
        '    Address: &address { type: string }\n    List: { type: array, items: *address }\n    Choice: { allOf: [*address] }\n    Plain: { type: object }\n',
    );
    expect(result.safe).toBe(true);
    expect([...result.readOnlySchemaNames]).toEqual(['Address', 'List', 'Choice']);
    expect(result.readOnlyPaths).toContainEqual(['components', 'schemas', 'List', 'items']);
  });

  it('refuses forward aliases, complex mapping keys, excessive depth and exponential expansion', () => {
    expect(
      inspectModelingYaml('name: &name Customer\nschemas: { *name: { type: object } }\n').safe,
    ).toBe(false);
    expect(
      inspectModelingYaml(HEADER + '    First: *later\n    Later: &later { type: string }\n').safe,
    ).toBe(false);
    expect(
      inspectModelingYaml(HEADER + `    Deep: ${'{ items: '.repeat(300)}{}${' }'.repeat(300)}\n`)
        .safe,
    ).toBe(false);
    const aliases = ['a: &a [value]'];
    for (let index = 1; index < 20; index += 1)
      aliases.push(
        `a${index}: &a${index} [*${index === 1 ? 'a' : `a${index - 1}`}, *${index === 1 ? 'a' : `a${index - 1}`} ]`,
      );
    expect(inspectModelingYaml(aliases.join('\n')).safe).toBe(false);
  });
});
