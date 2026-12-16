import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { mutateModelingYaml } from './modeling-yaml-edit';
import { prependModelingYaml } from './modeling-yaml-paths';

interface EditableSchema {
  properties: Record<string, Record<string, unknown>>;
  allOf?: unknown[];
}

const SOURCE = `openapi: 3.1.0
info: { title: Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer:
      type: object
      properties:
        name: { type: string } # Keep this annotation
        opaque: { type: [string, "null"], default: null, x-domain: crm }
    Denied: false
`;

describe('native Modeling mutations', () => {
  it.each(['2.0', '3.0.3', '3.1.0'])(
    'preserves unrelated native nodes through the editing lifecycle for %s',
    (version) => {
      const initial = parse(SOURCE);
      if (version !== '3.1.0') {
        initial.components.schemas.Denied = { type: 'string', enum: ['SEPA'] };
        initial.components.schemas.Customer.properties.opaque = {
          type: 'string',
          default: 'SEPA',
          'x-domain': 'crm',
          ...(version === '2.0' ? { 'x-nullable': true } : { nullable: true }),
        };
      }
      if (version === '2.0') {
        initial.swagger = version;
        delete initial.openapi;
        initial.definitions = initial.components.schemas;
        delete initial.components;
      } else initial.openapi = version;
      const root = version === '2.0' ? ['definitions'] : ['components', 'schemas'];
      let source = stringify(initial);
      const changes: ((schema: EditableSchema) => void)[] = [
        (schema) => {
          schema.properties['email'] = { type: 'string', format: 'email' };
        },
        (schema) => {
          schema.properties['email']!.description = 'Contact address';
          schema.properties['email']!.example = 'alice@example.com';
        },
        (schema) => {
          schema.properties['email']!.minLength = 2;
        },
        (schema) => {
          schema.properties['contact'] = schema.properties['email'];
          delete schema.properties['email'];
        },
        (schema) => {
          schema.properties['contact'] = {
            type: 'array',
            items: {
              $ref: `${version === '2.0' ? '#/definitions' : '#/components/schemas'}/Customer`,
            },
          };
        },
        (schema) => {
          schema.allOf = [{ type: 'object', additionalProperties: false }];
        },
        (schema) => {
          delete schema.properties['contact'];
        },
      ];
      for (const change of changes) {
        const candidate = parse(source);
        const schemas = version === '2.0' ? candidate.definitions : candidate.components.schemas;
        change(schemas.Customer);
        const proposed = stringify(candidate);
        const result = mutateModelingYaml(
          { exportYaml: source, persistedYaml: source },
          proposed,
          proposed,
          { kind: 'model' },
        );
        expect(result).not.toBeNull();
        source = result!.persistedYaml;
        const actual = root.reduce((value, key) => value[key], parse(source));
        expect(actual.Customer.properties.opaque).toEqual(
          initial[root[0]!]?.schemas?.Customer.properties.opaque ??
            initial.definitions.Customer.properties.opaque,
        );
        expect(actual.Denied).toEqual(
          version === '3.1.0' ? false : { type: 'string', enum: ['SEPA'] },
        );
        expect(parse(result!.exportYaml)).toEqual(result!.doc);
        expect(parse(source)).toEqual(candidate);
      }
    },
  );

  it('retains the comment and inserts a model in one native mutation', () => {
    const result = prependModelingYaml(
      { exportYaml: SOURCE, persistedYaml: SOURCE },
      ['components', 'schemas'],
      'Account',
    );
    expect(result?.persistedYaml).toContain('# Keep this annotation');
    expect(Object.keys(parse(result!.persistedYaml).components.schemas)).toEqual([
      'Account',
      'Customer',
      'Denied',
    ]);
    expect(
      prependModelingYaml(
        { exportYaml: SOURCE, persistedYaml: SOURCE },
        ['components', 'schemas'],
        'Customer',
      ),
    ).toBeNull();
  });
});

it.each([false, true])(
  'does not infer a model rename from removal and insertion (same schema: %s)',
  (sameSchema) => {
    const source = SOURCE + '    Consumer: { $ref: "#/components/schemas/Customer" }\n';
    const candidate = parse(source);
    const originalSchema = candidate.components.schemas.Customer;
    delete candidate.components.schemas.Customer;
    candidate.components.schemas.Account = sameSchema ? originalSchema : { type: 'integer' };
    const result = mutateModelingYaml(
      { exportYaml: source, persistedYaml: source },
      candidate,
      '',
      {
        kind: 'model',
      },
    );
    expect(result).not.toBeNull();
    expect(parse(result!.persistedYaml).components.schemas.Consumer.$ref).toBe(
      '#/components/schemas/Customer',
    );
    expect(candidate.components.schemas.Consumer.$ref).toBe('#/components/schemas/Customer');
  },
);

it('rejects a stale explicit rename without mutating its proposal or snapshot', () => {
  const candidate = parse(SOURCE);
  candidate.components.schemas.Account = candidate.components.schemas.Customer;
  delete candidate.components.schemas.Customer;
  const before = structuredClone(candidate);
  const result = mutateModelingYaml({ exportYaml: SOURCE, persistedYaml: SOURCE }, candidate, '', {
    kind: 'model',
    rename: { from: 'Missing', to: 'Account' },
  });
  expect(result).toBeNull();
  expect(candidate).toEqual(before);
});

it.each(['2.0', '3.1.0'])('renames explicitly without mutating the caller for %s', (version) => {
  const initial = parse(SOURCE);
  initial.components.schemas.Consumer = { $ref: '#/components/schemas/Customer/properties/name' };
  if (version === '2.0') {
    initial.swagger = version;
    delete initial.openapi;
    initial.definitions = initial.components.schemas;
    initial.definitions.Consumer.$ref = '#/definitions/Customer/properties/name';
    delete initial.components;
  }
  const source = stringify(initial);
  const candidate = parse(source);
  const schemas = version === '2.0' ? candidate.definitions : candidate.components.schemas;
  schemas['Account/Primary~$&'] = schemas.Customer;
  delete schemas.Customer;
  const before = structuredClone(candidate);
  const result = mutateModelingYaml({ exportYaml: source, persistedYaml: source }, candidate, '', {
    kind: 'model',
    rename: { from: 'Customer', to: 'Account/Primary~$&' },
  });
  expect(result).not.toBeNull();
  expect(result!.exportYaml).toContain('Account~1Primary~0$&/properties/name');
  expect(candidate).toEqual(before);
});
