import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';
import { load } from 'js-yaml';

import {
  createEmptyModelingField,
  createNewModelingModel,
  normalizeModelingField,
} from './modeling-form';
import { inspectModelingGraph, MODELING_UNSAFE_MESSAGE } from './modeling-graph-safety';
import { buildSchemaFromModel } from './modeling-schema-build';
import { partitionSchemasForModeling, tryParseModelFromSchema } from './modeling-schema-parse';
import { renameModelingSchemaRefsInFields } from './modeling-schema-ref';
import { loadSpecSnapshotsFromYaml } from './snapshots';

const CYCLIC = load('Node: &node\n  type: object\n  properties: { self: *node }\n') as Record<
  string,
  unknown
>;

describe('Modeling graph safety', () => {
  it('refuses self and mutual cycles before recursive projection', () => {
    expect(inspectModelingGraph(CYCLIC).reason).toBe('cycle');
    expect(tryParseModelFromSchema('Node', CYCLIC['Node'])).toBeNull();
    const left: Record<string, unknown> = {};
    const right = { left };
    left['right'] = right;
    expect(inspectModelingGraph(left).reason).toBe('cycle');
  });

  it('marks schemas sharing an anchored object opaque but keeps an independent neighbor editable', () => {
    const address = { type: 'object', properties: { city: { type: 'string' } } };
    const result = partitionSchemasForModeling({
      Address: address,
      Home: address,
      Work: address,
      Customer: { type: 'object', properties: { label: { type: 'string' } } },
    });
    expect(result.models.map((model) => model.name)).toEqual(['Customer']);
    expect(result.passthroughSchemas).toEqual({ Address: address, Home: address, Work: address });
    expect(result.passthroughSchemas['Home']).toBe(address);
  });

  it('bounds deep finite graphs and alias expansion independently of UI expansion', () => {
    expect(inspectModelingGraph({ default: Number.MAX_SAFE_INTEGER + 1 }).reason).toBe('precision');
    expect(inspectModelingGraph({ default: 9007199254740993n }).reason).toBe('precision');
    let deep: unknown = { type: 'string' };
    for (let index = 0; index < 300; index += 1) deep = { items: deep };
    expect(inspectModelingGraph(deep).reason).toBe('depth');
    let expansion: unknown = { value: 'shared' };
    for (let index = 0; index < 20; index += 1) expansion = [expansion, expansion];
    expect(inspectModelingGraph(expansion).reason).toBe('expansion');
  });

  it('guards normalizers, builders, reconciliation and snapshot loading', () => {
    const field = createEmptyModelingField();
    field.children = [field];
    expect(() => normalizeModelingField(field)).toThrow(MODELING_UNSAFE_MESSAGE);
    expect(() => renameModelingSchemaRefsInFields([field], 'Node', 'Customer')).toThrow(
      MODELING_UNSAFE_MESSAGE,
    );
    expect(() =>
      buildSchemaFromModel({ ...createNewModelingModel('Node'), fields: [field] }),
    ).toThrow(MODELING_UNSAFE_MESSAGE);
    expect(() =>
      loadSpecSnapshotsFromYaml(
        'openapi: 3.1.0\ninfo: { title: Graph API, version: 1.0.0 }\npaths: {}\ncomponents:\n  schemas:\n    Node: &node\n      type: object\n      properties: { self: *node }\n',
      ),
    ).toThrow(MODELING_UNSAFE_MESSAGE);
  });

  it('retains circular OpenAPI references as finite leaves', () => {
    const schema = { type: 'object', properties: { self: { $ref: '#/components/schemas/Node' } } };
    const model = tryParseModelFromSchema('Node', schema);
    if (!model) throw new Error('Missing projection');
    expect(inspectModelingGraph(schema).safe).toBe(true);
    expect(buildSchemaFromModel(model)).toEqual(schema);
    expect(model.fields[0]?.type).toBe('model');
  });
});

it('bounds cycle/alias graph analysis in a subprocess with a memory and time limit', () => {
  const url = new URL('./modeling-graph-safety.ts', import.meta.url).href;
  const result = spawnSync(
    process.execPath,
    [
      '--max-old-space-size=64',
      '--experimental-strip-types',
      '--input-type=module',
      '-e',
      `
    import { inspectModelingGraph } from ${JSON.stringify(url)};
    const self = {}; self.self = self;
    const left = {}; const right = { left }; left.right = right;
    for (const graph of [self, left]) if (inspectModelingGraph(graph).reason !== 'cycle') process.exit(1);
    let expansion = { value: 'shared' };
    for (let index = 0; index < 30; index++) expansion = [expansion, expansion];
    if (inspectModelingGraph(expansion).reason !== 'expansion') process.exit(2);
    console.log('bounded');
  `,
    ],
    { timeout: 3_000, encoding: 'utf8' },
  );
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  expect(result.stdout.trim()).toBe('bounded');
});
